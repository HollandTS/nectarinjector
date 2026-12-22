/**
 * Paint by numbers, world-space version: all Theater tiles' number maps are laid out on one big
 * map (exactly where the tiles sit on the canvas), the edges between materials are softened and
 * roughened on that map, and every material layer is sampled at the same world position. So a
 * transition that runs from one tile into the next stays one smooth line, with no seam at the
 * tile border.
 */
import type { CanvasImage, ProjectOverlay, GridType } from '../types';
import { GRID_CONFIGS } from '../constants';
import { getImageDrawPos } from './geoUtils';
import { loadImage } from './textureInjection';
import { getFullOverlaySurface } from './overlaySurfaceRenderer';
import { renderThreeDObjectCrop } from './threeDInjectionUtils';
import { SLOT_KEY_COLORS } from './paintByNumbers';
import type { MaterialSlotId } from './theaterCatalog';
import { type ShoreStyle, bankHeight, shadeShorePixel, sparklePixel, hexToRgb } from './shoreStyle';

export interface PaintWorldOptions {
    softness: number;   // edge blend radius in pixels (0 = hard pixel edges)
    roughness: number;  // 0..100, how wobbly the edges are
    /** Shores and water look on shore tiles: beach band (Shore sand material), wet sand, foam, surf lines,
     *  shallow water, 3D bank light and shadow, sun glints. */
    shore?: ShoreStyle;
    shading?: Partial<Record<MaterialSlotId, number>>; // 0..1: keep the stock light and shadow on that material (cliff faces)
    threeD?: Partial<Record<MaterialSlotId, string>>; // slot -> 3D target id: that material is taken from the 3D view (3D cliffs)
    /** slot -> a 3D plane (lit, with height): its render is repeated over every tile, cell by cell. */
    threeDTiles?: Partial<Record<MaterialSlotId, { targetId: string; i0: number; j0: number; rx: number; ry: number }>>;
    onProgress?: (text: string) => void;
}

function boxBlur(src: Float32Array, w: number, h: number, r: number, tmp: Float32Array): void {
    if (r <= 0) return;
    const win = 2 * r + 1;
    // horizontal: src -> tmp
    for (let y = 0; y < h; y++) {
        const row = y * w;
        let acc = 0;
        for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
        for (let x = 0; x < w; x++) {
            tmp[row + x] = acc / win;
            const add = src[row + Math.min(w - 1, x + r + 1)];
            const sub = src[row + Math.max(0, x - r)];
            acc += add - sub;
        }
    }
    // vertical: tmp -> src
    for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (let y = 0; y < h; y++) {
            src[y * w + x] = acc / win;
            const add = tmp[Math.min(h - 1, y + r + 1) * w + x];
            const sub = tmp[Math.max(0, y - r) * w + x];
            acc += add - sub;
        }
    }
}

function hash(ix: number, iy: number, seed: number): number {
    let h = (ix * 374761393 + iy * 668265263 + seed * 1274126177) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = h ^ (h >>> 16);
    return ((h >>> 0) % 10000) / 10000; // 0..1
}

/** Smooth value noise in -1..1 at world pixel (x, y). */
function valueNoise(x: number, y: number, scale: number, seed: number): number {
    const fx = x / scale, fy = y / scale;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
    const v = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    return v * 2 - 1;
}

/** Tiled layer moved and repeated (by whole cells) so it covers the box (x0, y0)-(x1, y1). */
function coverWorldBox(ov: ProjectOverlay, gridType: GridType, x0: number, y0: number, x1: number, y1: number): ProjectOverlay {
    if (ov.type === 'smart') return ov;
    const cfg = GRID_CONFIGS[gridType] || { width: 48, height: 24 };
    const foot = ((ov.filters?.staticScale as number) || 100) / 100;
    const tw = cfg.width * foot, th = cfg.height * foot;
    // iso cell coordinates of a point, relative to the layer's own apex
    const toIso = (x: number, y: number) => {
        const u = (x - ov.x) / (tw / 2), v = (y - ov.y) / (th / 2);
        return { i: (v + u) / 2, j: (v - u) / 2 };
    };
    const pts = [toIso(x0, y0), toIso(x1, y0), toIso(x0, y1), toIso(x1, y1)];
    const i0 = Math.floor(Math.min(...pts.map(p => p.i))) - 2, i1 = Math.ceil(Math.max(...pts.map(p => p.i))) + 2;
    const j0 = Math.floor(Math.min(...pts.map(p => p.j))) - 2, j1 = Math.ceil(Math.max(...pts.map(p => p.j))) + 2;
    return {
        ...ov,
        x: ov.x + (i0 - j0) * (tw / 2),
        y: ov.y + (i0 + j0) * (th / 2),
        repeatX: Math.max(1, i1 - i0),
        repeatY: Math.max(1, j1 - j0),
    } as ProjectOverlay;
}

function tileRect(img: CanvasImage, cellW: number, cellH: number) {
    const p = getImageDrawPos(img, cellW, cellH);
    return { x: Math.round(p.x) + (img.offsetX || 0), y: Math.round(p.y) + (img.offsetY || 0), w: img.width, h: img.height };
}

/**
 * Paints the given tiles. materials maps each slot to a layer id (slots without a layer keep the
 * tile's vanilla pixels). Returns new src per tile id.
 */
export async function paintTilesWorld(
    targets: CanvasImage[],
    materials: Partial<Record<MaterialSlotId, string | null>>,
    overlays: ProjectOverlay[],
    gridType: GridType,
    opts: PaintWorldOptions
): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (targets.length === 0) return out;
    const cfg = GRID_CONFIGS[gridType] || { width: 48, height: 24 };

    // 1. World box of all target tiles.
    const rects = targets.map(t => tileRect(t, cfg.width, cfg.height));
    const pad = Math.max(2, Math.ceil(opts.softness) * 2 + 2);
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const r of rects) { bx0 = Math.min(bx0, r.x); by0 = Math.min(by0, r.y); bx1 = Math.max(bx1, r.x + r.w); by1 = Math.max(by1, r.y + r.h); }
    bx0 -= pad; by0 -= pad; bx1 += pad; by1 += pad;
    const W = Math.ceil(bx1 - bx0), H = Math.ceil(by1 - by0), N = W * H;

    // 2. Number maps and vanilla pictures laid out on the world map.
    opts.onProgress?.('Laying out the number maps...');
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = W; maskCanvas.height = H;
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
    mctx.imageSmoothingEnabled = false;
    const origCanvas = document.createElement('canvas');
    origCanvas.width = W; origCanvas.height = H;
    const octx = origCanvas.getContext('2d', { willReadFrequently: true })!;
    octx.imageSmoothingEnabled = false;
    const loaded: { img: CanvasImage; rect: ReturnType<typeof tileRect>; mask: HTMLImageElement; base: HTMLImageElement }[] = [];
    // Flat tiles (all cells one height): their LAT edges may wobble inside the tile. -1 = never warp.
    const flatLevel = new Int8Array(N).fill(-1);
    const shoreTile = new Uint8Array(N);
    for (let i = 0; i < targets.length; i++) {
        const img = targets[i];
        if (!img.injectionMaskSrc) continue;
        const mask = await loadImage(img.injectionMaskSrc);
        const base = await loadImage(img.originalSrc || img.src);
        if (!mask || !base || mask.width !== img.width || mask.height !== img.height) continue;
        const r = rects[i];
        mctx.drawImage(mask, r.x - bx0, r.y - by0);
        octx.drawImage(base, r.x - bx0, r.y - by0);
        loaded.push({ img, rect: r, mask, base });
        if (/^(shore|wslope)/i.test(img.name || '')) {
            const scv = document.createElement('canvas');
            scv.width = img.width; scv.height = img.height;
            const scx = scv.getContext('2d', { willReadFrequently: true })!;
            scx.drawImage(mask, 0, 0);
            const sd = scx.getImageData(0, 0, img.width, img.height).data;
            for (let ty = 0; ty < img.height; ty++) for (let tx = 0; tx < img.width; tx++) {
                if (sd[(ty * img.width + tx) * 4 + 3] < 128) continue;
                const wx = r.x - bx0 + tx, wy = r.y - by0 + ty;
                if (wx >= 0 && wy >= 0 && wx < W && wy < H) shoreTile[wy * W + wx] = 1;
            }
        }
        const cells = img.tmpCells || [];
        const flat = cells.length > 0 && cells.every(c => (c.height || 0) === (cells[0].height || 0));
        if (flat) {
            const lvl = Math.max(0, Math.min(100, img.heightLevel || 0));
            const mc = document.createElement('canvas');
            mc.width = img.width; mc.height = img.height;
            const mcx = mc.getContext('2d', { willReadFrequently: true })!;
            mcx.drawImage(mask, 0, 0);
            const md = mcx.getImageData(0, 0, img.width, img.height).data;
            for (let ty = 0; ty < img.height; ty++) for (let tx = 0; tx < img.width; tx++) {
                if (md[(ty * img.width + tx) * 4 + 3] < 128) continue;
                const wx = r.x - bx0 + tx, wy = r.y - by0 + ty;
                if (wx >= 0 && wy >= 0 && wx < W && wy < H) flatLevel[wy * W + wx] = lvl;
            }
        }
    }
    const maskPx = mctx.getImageData(0, 0, W, H).data;
    const origPx = octx.getImageData(0, 0, W, H).data;

    // 3. Label every world pixel with its material (-1 = none).
    const slotIds = Object.keys(SLOT_KEY_COLORS) as MaterialSlotId[];
    const keys = slotIds.map(id => SLOT_KEY_COLORS[id]);
    const labels = new Int8Array(N).fill(-1);
    const present = new Set<number>();
    for (let p = 0, q = 0; p < N; p++, q += 4) {
        if (maskPx[q + 3] < 128) continue;
        const r = maskPx[q], g = maskPx[q + 1], b = maskPx[q + 2];
        for (let k = 0; k < keys.length; k++) {
            const c = keys[k];
            if (Math.abs(c.r - r) + Math.abs(c.g - g) + Math.abs(c.b - b) <= 12) { labels[p] = k; present.add(k); break; }
        }
    }

    // 3a. Shorelines: on shore tiles, the land next to the water becomes a beach band (when the
    // Shore sand material is set), with a wobbly width. Distances are kept for wet sand and foam.
    const waterK = slotIds.indexOf('water'), clearK = slotIds.indexOf('clear'), beachK = slotIds.indexOf('shoresand');
    let distToWater: Float32Array | null = null, distToLand: Float32Array | null = null;
    let bankH: Float32Array | null = null;
    const sh = opts.shore;
    if (sh && present.has(waterK)) {
        const chamfer = (isSource: (p: number) => boolean): Float32Array => {
            const D = new Float32Array(N).fill(1e6);
            for (let p = 0; p < N; p++) if (isSource(p)) D[p] = 0;
            const a = 1, b = Math.SQRT2;
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                const p = y * W + x; let v = D[p];
                if (x > 0) v = Math.min(v, D[p - 1] + a);
                if (y > 0) { v = Math.min(v, D[p - W] + a); if (x > 0) v = Math.min(v, D[p - W - 1] + b); if (x < W - 1) v = Math.min(v, D[p - W + 1] + b); }
                D[p] = v;
            }
            for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
                const p = y * W + x; let v = D[p];
                if (x < W - 1) v = Math.min(v, D[p + 1] + a);
                if (y < H - 1) { v = Math.min(v, D[p + W] + a); if (x < W - 1) v = Math.min(v, D[p + W + 1] + b); if (x > 0) v = Math.min(v, D[p + W - 1] + b); }
                D[p] = v;
            }
            return D;
        };
        distToWater = chamfer(p => labels[p] === waterK);
        distToLand = chamfer(p => labels[p] >= 0 && labels[p] !== waterK);
        const beachOn = beachK >= 0 && !!materials.shoresand && sh.beachWidth > 0;
        if (beachOn) {
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                const p = y * W + x;
                if (!shoreTile[p] || labels[p] !== clearK) continue;
                const n = valueNoise(x + bx0, y + by0, 22, 777) * 0.65 + valueNoise(x + bx0, y + by0, 7, 778) * 0.35;
                const width = sh.beachWidth * (1 + sh.beachWobble * 0.8 * n);
                if (distToWater[p] <= width) { labels[p] = beachK; present.add(beachK); }
            }
        }
        // 3D bank height (shore tiles only), softened so its light and shadow are smooth
        if (sh.bank > 0) {
            bankH = new Float32Array(N);
            for (let p = 0; p < N; p++) {
                if (!shoreTile[p] || labels[p] < 0) continue;
                bankH[p] = bankHeight(labels[p] === waterK, distToWater[p], distToLand[p], sh);
            }
            boxBlur(bankH, W, H, 1, new Float32Array(N));
        }
    }

    // 3b. Organic LAT edges (as Theater Forge does): the number map is read through a smooth
    // world-space wobble, so the straight template edges become natural curves. The wobble fades
    // to zero at every cell border, so each tile still meets any neighbour the way the game expects.
    {
        const rough = Math.max(0, Math.min(1, opts.roughness / 100));
        if (rough > 0.001) {
            opts.onProgress?.('Shaping the edges...');
            const w2 = cfg.width / 2, h2 = cfg.height / 2;
            const ampX = rough * cfg.width * 0.28, ampY = rough * cfg.height * 0.28;
            const scale = cfg.width * 0.75;
            const warped = new Int8Array(labels);
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const p = y * W + x;
                    const lvl = flatLevel[p];
                    if (lvl < 0 || labels[p] < 0) continue;
                    const X = x + bx0, Y = y + by0 + lvl * h2;
                    const ic = (Y / h2 + X / w2) / 2, jc = (Y / h2 - X / w2) / 2;
                    const fi = ic - Math.floor(ic), fj = jc - Math.floor(jc);
                    const d = Math.min(fi, 1 - fi, fj, 1 - fj);
                    const fade = d >= 0.24 ? 1 : (d <= 0 ? 0 : (d / 0.24) * (d / 0.24) * (3 - 2 * (d / 0.24)));
                    if (fade <= 0) continue;
                    const nx = valueNoise(X, Y, scale, 501) * 0.7 + valueNoise(X, Y, scale * 0.35, 502) * 0.3;
                    const ny = valueNoise(X, Y, scale, 601) * 0.7 + valueNoise(X, Y, scale * 0.35, 602) * 0.3;
                    const sx = Math.round(x + nx * ampX * fade), sy = Math.round(y + ny * ampY * fade);
                    if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
                    const q = sy * W + sx;
                    if (labels[q] >= 0 && flatLevel[q] === lvl) warped[p] = labels[q];
                }
            }
            labels.set(warped);
        }
    }

    // Classes: one per slot that has a layer, plus "keep vanilla" for the rest.
    type Cls = { slots: number[]; surface: { data: Uint8ClampedArray; ox: number; oy: number; w: number; h: number } | null; seed: number; shade: number; meanLum: number };
    const classes: Cls[] = [];
    const keepSlots: number[] = [];
    for (const k of present) {
        const t3d = opts.threeD?.[slotIds[k]];
        if (t3d) {
            opts.onProgress?.('Rendering the 3D cliffs...');
            const crop = await renderThreeDObjectCrop(t3d, Math.round(bx0), Math.round(by0), W, H);
            if (crop) {
                const data = crop.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, crop.width, crop.height).data;
                classes.push({ slots: [k], surface: { data, ox: Math.round(bx0), oy: Math.round(by0), w: crop.width, h: crop.height }, seed: k * 7919 + 13, shade: 0, meanLum: 128 });
                continue;
            }
        }
        const tile3d = opts.threeDTiles?.[slotIds[k]];
        if (tile3d) {
            opts.onProgress?.(`Rendering the 3D ${slotIds[k]} material...`);
            const cw = cfg.width, ch = cfg.height;
            // screen box of the plane (with room for its height)
            const corners = [[tile3d.i0, tile3d.j0], [tile3d.i0 + tile3d.rx, tile3d.j0], [tile3d.i0, tile3d.j0 + tile3d.ry], [tile3d.i0 + tile3d.rx, tile3d.j0 + tile3d.ry]]
                .map(([i, j]) => ({ x: (i - j) * cw / 2, y: (i + j) * ch / 2 }));
            const cx0 = Math.floor(Math.min(...corners.map(c => c.x))), cx1 = Math.ceil(Math.max(...corners.map(c => c.x)));
            const cy0 = Math.floor(Math.min(...corners.map(c => c.y))) - ch * 4, cy1 = Math.ceil(Math.max(...corners.map(c => c.y))) + ch;
            const crop = await renderThreeDObjectCrop(tile3d.targetId, cx0, cy0, cx1 - cx0, cy1 - cy0);
            if (crop) {
                const cd = crop.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, crop.width, crop.height).data;
                // Build a world-box surface by repeating the plane's render cell by cell (iso wrap).
                const data = new Uint8ClampedArray(N * 4);
                const w2 = cw / 2, h2 = ch / 2;
                const m = 0.02;
                for (let y = 0; y < H; y++) {
                    for (let x = 0; x < W; x++) {
                        const p = y * W + x;
                        if (labels[p] !== k) continue;
                        const X = x + bx0, Y = y + by0;
                        const ic = (Y / h2 + X / w2) / 2, jc = (Y / h2 - X / w2) / 2;
                        let fi = (ic - tile3d.i0) % tile3d.rx; if (fi < 0) fi += tile3d.rx;
                        let fj = (jc - tile3d.j0) % tile3d.ry; if (fj < 0) fj += tile3d.ry;
                        fi = Math.min(tile3d.rx - m, Math.max(m, fi)); fj = Math.min(tile3d.ry - m, Math.max(m, fj));
                        const ii = tile3d.i0 + fi, jj = tile3d.j0 + fj;
                        const sx = Math.round((ii - jj) * w2 - cx0), sy = Math.round((ii + jj) * h2 - cy0);
                        if (sx < 0 || sy < 0 || sx >= crop.width || sy >= crop.height) continue;
                        const q = (sy * crop.width + sx) * 4;
                        data[p * 4] = cd[q]; data[p * 4 + 1] = cd[q + 1]; data[p * 4 + 2] = cd[q + 2]; data[p * 4 + 3] = cd[q + 3];
                    }
                }
                classes.push({ slots: [k], surface: { data, ox: bx0, oy: by0, w: W, h: H }, seed: k * 7919 + 13, shade: 0, meanLum: 128 });
                continue;
            }
        }
        const layerId = materials[slotIds[k]];
        const ov = layerId ? overlays.find(o => o.id === layerId) : null;
        if (!ov || !ov.src) { keepSlots.push(k); continue; }
        opts.onProgress?.(`Reading the ${slotIds[k]} layer...`);
        // A material covers every Theater tile, wherever its layer sits: a tiled layer is grown
        // (whole cells only, so its texture lines up with the layer itself) until it covers the
        // whole world box. Before, tiles outside the layer kept their vanilla look.
        // The layer is rendered once where it sits (all its own filters, chaos and brushes) and that
        // block is repeated over every tile: by whole cells for a repeating layer, as a rectangle for
        // an image layer. Before, the layer was grown to cover everything, which could fail on big
        // areas and left many tiles with their vanilla look.
        const surf = await getFullOverlaySurface({ ...ov, isVisible: true }, gridType, overlays);
        if (!surf) { keepSlots.push(k); continue; }
        const sw = surf.canvas.width, sh = surf.canvas.height;
        const sdata = surf.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, sw, sh).data;
        const data = new Uint8ClampedArray(N * 4);
        const isTiled = ov.type !== 'smart';
        const foot = ((ov.filters?.staticScale as number) || 100) / 100;
        const tw2 = (cfg.width * foot) / 2, th2 = (cfg.height * foot) / 2;
        const rx = Math.max(1, Number(ov.repeatX) || 1), ry = Math.max(1, Number(ov.repeatY) || 1);
        const m = 0.03;
        let filled = 0;
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const p = y * W + x;
                if (labels[p] !== k) continue;
                const X = x + bx0, Y = y + by0;
                let lx: number, ly: number;
                if (isTiled) {
                    const u = (X - ov.x) / tw2, v = (Y - ov.y) / th2;
                    let ic = (v + u) / 2, jc = (v - u) / 2;
                    ic = ((ic % rx) + rx) % rx; jc = ((jc % ry) + ry) % ry;
                    ic = Math.min(rx - m, Math.max(m, ic)); jc = Math.min(ry - m, Math.max(m, jc));
                    lx = Math.round(ov.x + (ic - jc) * tw2 - surf.originX);
                    ly = Math.round(ov.y + (ic + jc) * th2 - surf.originY);
                } else {
                    lx = ((Math.round(X - surf.originX) % sw) + sw) % sw;
                    ly = ((Math.round(Y - surf.originY) % sh) + sh) % sh;
                }
                if (lx < 0 || ly < 0 || lx >= sw || ly >= sh) continue;
                const q = (ly * sw + lx) * 4;
                if (sdata[q + 3] < 8) continue;
                data[p * 4] = sdata[q]; data[p * 4 + 1] = sdata[q + 1]; data[p * 4 + 2] = sdata[q + 2]; data[p * 4 + 3] = sdata[q + 3];
                filled++;
            }
        }
        if (filled === 0) { keepSlots.push(k); continue; }
        const shade = Math.max(0, Math.min(1, opts.shading?.[slotIds[k]] ?? 0));
        let meanLum = 128;
        if (shade > 0) {
            let sum = 0, cnt = 0;
            for (let p = 0; p < N; p++) if (labels[p] === k) { const q = p * 4; sum += origPx[q] * 0.299 + origPx[q + 1] * 0.587 + origPx[q + 2] * 0.114; cnt++; }
            if (cnt > 0) meanLum = Math.max(8, sum / cnt);
        }
        classes.push({ slots: [k], surface: { data, ox: bx0, oy: by0, w: W, h: H }, seed: k * 7919 + 13, shade, meanLum });
    }
    if (keepSlots.length) classes.push({ slots: keepSlots, surface: null, seed: 99991, shade: 0, meanLum: 128 });

    // 4. Soft, rough weights per class, accumulated straight into the colour.
    const r = Math.max(0, Math.round(opts.softness));
    const amp = Math.max(0, Math.min(1, opts.roughness / 100)) * 0.6;
    const valid = new Float32Array(N);
    for (let p = 0; p < N; p++) valid[p] = labels[p] >= 0 ? 1 : 0;
    const tmp = new Float32Array(N);
    if (r > 0) { boxBlur(valid, W, H, r, tmp); boxBlur(valid, W, H, Math.max(1, r >> 1), tmp); }
    const accR = new Float32Array(N), accG = new Float32Array(N), accB = new Float32Array(N), sumW = new Float32Array(N);
    const ind = new Float32Array(N);
    const noiseScale = Math.max(3, r * 1.5 + 3);
    for (let ci = 0; ci < classes.length; ci++) {
        const cls = classes[ci];
        opts.onProgress?.(`Blending materials ${ci + 1}/${classes.length}...`);
        await new Promise(res => setTimeout(res, 0));
        const inSet = new Uint8Array(keys.length);
        cls.slots.forEach(k => { inSet[k] = 1; });
        for (let p = 0; p < N; p++) ind[p] = labels[p] >= 0 && inSet[labels[p]] ? 1 : 0;
        if (r > 0) { boxBlur(ind, W, H, r, tmp); boxBlur(ind, W, H, Math.max(1, r >> 1), tmp); }
        const s = cls.surface;
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const p = y * W + x;
                if (labels[p] < 0) continue;
                const v = valid[p];
                if (v <= 1e-6) continue;
                let w = ind[p] / v;
                if (w <= 0.0005) continue;
                if (w < 0.9995 && amp > 0) {
                    const n = valueNoise(x + bx0, y + by0, noiseScale, cls.seed) * 0.65 + valueNoise(x + bx0, y + by0, noiseScale * 0.4, cls.seed + 1) * 0.35;
                    w = Math.max(0, w * (1 + amp * n));
                    if (w <= 0) continue;
                }
                let cr: number, cg: number, cb: number;
                if (s) {
                    const lx = Math.round(x + bx0 - s.ox), ly = Math.round(y + by0 - s.oy);
                    if (lx < 0 || ly < 0 || lx >= s.w || ly >= s.h) {
                        const q = p * 4; cr = origPx[q]; cg = origPx[q + 1]; cb = origPx[q + 2];
                    } else {
                        const q = (ly * s.w + lx) * 4;
                        if (s.data[q + 3] < 8) { const q2 = p * 4; cr = origPx[q2]; cg = origPx[q2 + 1]; cb = origPx[q2 + 2]; }
                        else {
                            cr = s.data[q]; cg = s.data[q + 1]; cb = s.data[q + 2];
                            if (cls.shade > 0) {
                                const o = p * 4;
                                const lum = origPx[o] * 0.299 + origPx[o + 1] * 0.587 + origPx[o + 2] * 0.114;
                                const f = Math.max(0.25, Math.min(2.2, 1 + cls.shade * (lum / cls.meanLum - 1)));
                                cr = Math.min(255, cr * f); cg = Math.min(255, cg * f); cb = Math.min(255, cb * f);
                            }
                        }
                    }
                } else {
                    const q = p * 4; cr = origPx[q]; cg = origPx[q + 1]; cb = origPx[q + 2];
                }
                accR[p] += w * cr; accG[p] += w * cg; accB[p] += w * cb; sumW[p] += w;
            }
        }
    }

    // 5. Cut each tile back out of the world map (only where its own number map has a colour).
    opts.onProgress?.('Writing the tiles...');
    const rgbTmp: [number, number, number] = [0, 0, 0];
    const foamRgb = hexToRgb(sh?.foamColor || '#eef4f8');
    const shallowRgb = hexToRgb(sh?.shallowColor || '#3f8f8a');
    for (const { img, rect, mask, base } of loaded) {
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(base, 0, 0);
        const px = ctx.getImageData(0, 0, img.width, img.height);
        const mc = document.createElement('canvas');
        mc.width = img.width; mc.height = img.height;
        const mcx = mc.getContext('2d', { willReadFrequently: true })!;
        mcx.drawImage(mask, 0, 0);
        const own = mcx.getImageData(0, 0, img.width, img.height).data;
        const d = px.data;
        for (let ty = 0; ty < img.height; ty++) {
            for (let tx = 0; tx < img.width; tx++) {
                const q = (ty * img.width + tx) * 4;
                if (d[q + 3] === 0 || own[q + 3] < 128) continue;
                const wx = rect.x - bx0 + tx, wy = rect.y - by0 + ty;
                const p = wy * W + wx;
                const sw = sumW[p];
                if (sw <= 1e-6) continue;
                let cr = accR[p] / sw, cg = accG[p] / sw, cb = accB[p] / sw;
                if (sh && distToWater && distToLand) {
                    const X = wx + bx0, Y = wy + by0;
                    const isW = labels[p] === waterK;
                    rgbTmp[0] = cr; rgbTmp[1] = cg; rgbTmp[2] = cb;
                    if (shoreTile[p]) {
                        let gx = 0, gy = 0;
                        if (bankH && wx > 0 && wy > 0 && wx < W - 1 && wy < H - 1) {
                            gx = (bankH[p + 1] - bankH[p - 1]) / 2;
                            gy = (bankH[p + W] - bankH[p - W]) / 2;
                        }
                        shadeShorePixel(rgbTmp, {
                            isWater: isW, dWater: distToWater[p], dLand: distToLand[p], gx, gy,
                            n1: valueNoise(X, Y, 18, 881), n2: valueNoise(X, Y, 5, 882), rnd: 0,
                        }, sh, foamRgb, shallowRgb);
                    }
                    if (isW) sparklePixel(rgbTmp, sh, hash(X, Y, 991), valueNoise(X, Y, 30, 992));
                    cr = rgbTmp[0]; cg = rgbTmp[1]; cb = rgbTmp[2];
                }
                d[q] = Math.max(0, Math.min(255, Math.round(cr)));
                d[q + 1] = Math.max(0, Math.min(255, Math.round(cg)));
                d[q + 2] = Math.max(0, Math.min(255, Math.round(cb)));
            }
        }
        ctx.putImageData(px, 0, 0);
        out.set(img.id, c.toDataURL('image/png'));
    }
    return out;
}
