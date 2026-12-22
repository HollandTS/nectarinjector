/**
 * Live map preview (Phase 3): a small random map built from the tiles on the canvas, with the
 * same LAT rule as the game (and Theater Forge's preview): a cell of the set's ground that touches
 * clear on some sides gets LAT tile (bitmask + 1), where the bits are the clear sides:
 * 1 = north (ty - 1), 2 = east (tx + 1), 4 = south (ty + 1), 8 = west (tx - 1).
 * A ground cell with no clear neighbour gets the set's full tile, a clear cell a clear tile.
 * Random copies (a, b, c ...) are mixed in, so you see how the set repeats on a real map.
 */
import type { CanvasImage } from '../types';
import { getImageDrawPos, isoToScreen } from './geoUtils';
import { SLOT_KEY_COLORS } from './paintByNumbers';

export const PREVIEW_PAIRS: { id: string; label: string; lat: string; base: string }[] = [
    { id: 'green', label: 'Green on clear', lat: 'glat', base: 'green' },
    { id: 'rough', label: 'Rough on clear', lat: 'clat', base: 'ruff' },
    { id: 'sand', label: 'Sand on clear', lat: 'dlat', base: 'sandy' },
    { id: 'pave', label: 'Pavement on clear', lat: 'plat', base: 'pvclr' },
    { id: 'blue', label: 'Blue on clear', lat: 'blat', base: 'blue' },
    { id: 'crystal', label: 'Crystal on clear', lat: 'cylat', base: 'crys' },
];

function rng(seed: number) {
    let s = (seed >>> 0) || 1;
    return () => {
        s ^= s << 13; s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5; s >>>= 0;
        return s / 4294967296;
    };
}

/** Clear / ground cell map from smoothed noise (true = the set's ground). */
export function makePreviewCells(size: number, fill: number, seed: number): boolean[][] {
    const r = rng(seed);
    const n = size + 4;
    let a: number[][] = Array.from({ length: n }, () => Array.from({ length: n }, () => r()));
    for (let k = 0; k < 3; k++) {
        const b = a.map(row => row.slice());
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const g = (yy: number, xx: number) => a[(yy + n) % n][(xx + n) % n];
            b[y][x] = (g(y, x) + g(y - 1, x) + g(y + 1, x) + g(y, x - 1) + g(y, x + 1)) / 5;
        }
        a = b;
    }
    const inner = a.slice(2, n - 2).map(row => row.slice(2, n - 2));
    const flat = inner.flat().sort((p, q) => p - q);
    const thr = flat[Math.max(0, Math.min(flat.length - 1, Math.floor(flat.length * (1 - fill))))];
    return inner.map(row => row.map(v => v > thr));
}

export interface PreviewResult {
    canvas: HTMLCanvasElement;
    missing: string[];
    placed: number;
}

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImg(src: string): Promise<HTMLImageElement | null> {
    let p = imgCache.get(src);
    if (!p) {
        p = new Promise(res => {
            const im = new Image();
            im.onload = () => res(im);
            im.onerror = () => res(null);
            im.src = src;
        });
        imgCache.set(src, p);
        if (imgCache.size > 400) imgCache.delete(imgCache.keys().next().value as string);
    }
    return p;
}

/** Draws the preview map from the canvas tiles (by file name). */
export async function renderMapPreview(
    images: CanvasImage[],
    pairId: string,
    size: number,
    fill: number,
    seed: number,
    cellW = 48,
    cellH = 24
): Promise<PreviewResult> {
    const pair = PREVIEW_PAIRS.find(p => p.id === pairId) || PREVIEW_PAIRS[0];
    const byName = new Map<string, CanvasImage>();
    for (const img of images) {
        const k = (img.name || '').toLowerCase();
        if (/\.(tem|tmp)$/.test(k) && !byName.has(k)) byName.set(k, img);
    }
    const variantsOf = (stem: string) => [...byName.keys()].filter(k => new RegExp(`^${stem}[a-z]?\\.(tem|tmp)$`).test(k));
    const cells = makePreviewCells(size, fill, seed);
    const r = rng(seed * 31 + 7);
    const pick: (CanvasImage | null)[][] = [];
    const missing = new Set<string>();
    for (let ty = 0; ty < size; ty++) {
        pick.push([]);
        for (let tx = 0; tx < size; tx++) {
            let stem: string;
            if (cells[ty][tx]) {
                let bm = 0;
                const sides: [number, number, number][] = [[1, 0, -1], [2, 1, 0], [4, 0, 1], [8, -1, 0]];
                for (const [bit, dx, dy] of sides) {
                    const nx = tx + dx, ny = ty + dy;
                    if (nx >= 0 && nx < size && ny >= 0 && ny < size && !cells[ny][nx]) bm |= bit;
                }
                stem = bm ? `${pair.lat}${String(bm + 1).padStart(2, '0')}` : `${pair.base}01`;
            } else {
                stem = 'clear01';
            }
            const vs = variantsOf(stem);
            if (vs.length === 0) { missing.add(`${stem}.tem`); pick[ty].push(null); continue; }
            pick[ty].push(byName.get(vs[Math.floor(r() * vs.length)])!);
        }
    }
    // Screen size of the map
    const pad = cellH * 2;
    const width = size * cellW + pad * 2;
    const height = size * cellH + pad * 2;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const ox = (size * cellW) / 2 + pad; // iso (0,0) apex x
    const oy = pad;
    let placed = 0;
    for (let s = 0; s <= 2 * (size - 1); s++) {
        for (let ty = 0; ty < size; ty++) {
            const tx = s - ty;
            if (tx < 0 || tx >= size) continue;
            const img = pick[ty][tx];
            if (!img) continue;
            const el = await loadImg(img.src);
            if (!el) continue;
            const at = getImageDrawPos({ ...img, gridX: tx, gridY: ty, heightLevel: 0 }, cellW, cellH);
            ctx.drawImage(el, Math.round(at.x + ox), Math.round(at.y + oy));
            placed++;
        }
    }
    return { canvas, missing: [...missing].sort(), placed };
}

// ---------------------------------------------------------------- water + shores preview

export interface LayoutEntryLite { anchor: [number, number]; world: [number, number, number]; }

/**
 * A little coast: the shore pieces from Theater Forge's shore puzzle, painted as they are on your
 * canvas, with water filled in on their water side and clear land on the other side (the side is
 * read from each shore tile's number map along its edges).
 */
export async function renderWaterPreview(
    images: CanvasImage[],
    waterTemplate: Record<string, LayoutEntryLite>,
    seed: number,
    cellW = 48,
    cellH = 24
): Promise<PreviewResult> {
    const byName = new Map<string, CanvasImage>();
    for (const img of images) {
        const k = (img.name || '').toLowerCase();
        if (/\.(tem|tmp)$/.test(k) && !byName.has(k)) byName.set(k, img);
    }
    const missing: string[] = [];
    type Placed = { img: CanvasImage; gx: number; gy: number };
    const placed: Placed[] = [];
    const occ = new Map<string, { p: Placed; col: number; row: number }>();
    for (const [name, e] of Object.entries(waterTemplate)) {
        if (!name.startsWith('shore')) continue;
        const img = byName.get(name);
        if (!img) { missing.push(name); continue; }
        const cells = img.tmpCells && img.tmpCells.length ? img.tmpCells : [{ col: 0, row: 0, height: 0, rampType: 0 }];
        let a = cells[0];
        for (const c of cells) if (c.row < a.row || (c.row === a.row && c.col < a.col)) a = c;
        const pl: Placed = { img, gx: Math.round(e.world[0] / 2) - a.col, gy: Math.round(-e.world[1] / 2) - a.row };
        placed.push(pl);
        for (const c of cells) occ.set(`${pl.gx + c.col},${pl.gy + c.row}`, { p: pl, col: c.col, row: c.row });
    }
    if (placed.length === 0) {
        const c = document.createElement('canvas'); c.width = 1; c.height = 1;
        return { canvas: c, missing: missing.length ? missing : ['shore01.tem'], placed: 0 };
    }
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (const k of occ.keys()) { const [i, j] = k.split(',').map(Number); i0 = Math.min(i0, i); j0 = Math.min(j0, j); i1 = Math.max(i1, i); j1 = Math.max(j1, j); }
    const M = 3; i0 -= M; j0 -= M; i1 += M; j1 += M;

    // read each shore tile's number map once
    const maskData = new Map<string, { d: Uint8ClampedArray; w: number; h: number }>();
    for (const pl of placed) {
        if (maskData.has(pl.img.id) || !pl.img.injectionMaskSrc) continue;
        const el = await loadImg(pl.img.injectionMaskSrc);
        if (!el) continue;
        const c = document.createElement('canvas'); c.width = el.width; c.height = el.height;
        const cx = c.getContext('2d', { willReadFrequently: true })!; cx.drawImage(el, 0, 0);
        maskData.set(pl.img.id, { d: cx.getImageData(0, 0, el.width, el.height).data, w: el.width, h: el.height });
    }
    const wk = SLOT_KEY_COLORS.water;
    const isWaterAt = (o: { p: Placed; col: number; row: number }, pi: number, pj: number): boolean | null => {
        const md = maskData.get(o.p.img.id);
        if (!md) return null;
        const at = getImageDrawPos({ ...o.p.img, gridX: o.p.gx, gridY: o.p.gy, heightLevel: 0 }, cellW, cellH);
        const s = isoToScreen(o.p.gx + pi, o.p.gy + pj, cellW, cellH);
        const x = Math.round(s.x - at.x), y = Math.round(s.y - at.y);
        let water = 0, land = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= md.w || yy >= md.h) continue;
            const q = (yy * md.w + xx) * 4;
            if (md.d[q + 3] < 128) continue;
            if (Math.abs(md.d[q] - wk.r) + Math.abs(md.d[q + 1] - wk.g) + Math.abs(md.d[q + 2] - wk.b) <= 12) water++; else land++;
        }
        if (water + land === 0) return null;
        return water > land;
    };
    // seeds: empty cells next to a shore cell, classified from that cell's edge
    const cls = new Map<string, boolean>(); // true = water
    const queue: [number, number][] = [];
    const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [k, o] of occ) {
        const [ci, cj] = k.split(',').map(Number);
        for (const [dx, dy] of dirs) {
            const nk = `${ci + dx},${cj + dy}`;
            if (occ.has(nk) || cls.has(nk)) continue;
            // a point just inside this cell, near the middle of the shared edge (cell-local iso coords)
            const pi = o.col + 0.5 + dx * 0.38, pj = o.row + 0.5 + dy * 0.38;
            const w = isWaterAt(o, pi, pj);
            if (w === null) continue;
            cls.set(nk, w);
            queue.push([ci + dx, cj + dy]);
        }
    }
    for (let q = 0; q < queue.length; q++) {
        const [ci, cj] = queue[q];
        const v = cls.get(`${ci},${cj}`)!;
        for (const [dx, dy] of dirs) {
            const ni = ci + dx, nj = cj + dy;
            if (ni < i0 || nj < j0 || ni > i1 || nj > j1) continue;
            const nk = `${ni},${nj}`;
            if (occ.has(nk) || cls.has(nk)) continue;
            cls.set(nk, v);
            queue.push([ni, nj]);
        }
    }
    const waterTiles = [...byName.values()].filter(i => /^water\d+[a-z]?\.(tem|tmp)$/i.test(i.name || '') && (i.tmpCells || []).length === 1);
    const clearTiles = [...byName.values()].filter(i => /^clear01[a-z]?\.(tem|tmp)$/i.test(i.name || ''));
    if (waterTiles.length === 0) missing.push('water09.tem (place the Water module)');
    if (clearTiles.length === 0) missing.push('clear01.tem (place the Ground + LATs module)');
    const r = rng(seed * 13 + 5);

    const cols = i1 - i0 + 1, rows = j1 - j0 + 1;
    const pad = cellH * 2;
    const canvas = document.createElement('canvas');
    canvas.width = (cols + rows) * (cellW / 2) + pad * 2;
    canvas.height = (cols + rows) * (cellH / 2) + pad * 2;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const ox = (rows) * (cellW / 2) + pad - (i0 - j0) * (cellW / 2);
    const oy = pad - (i0 + j0) * (cellH / 2);
    let count = 0;
    const drawn = new Set<Placed>();
    for (let s = i0 + j0; s <= i1 + j1; s++) {
        for (let cj = j0; cj <= j1; cj++) {
            const ci = s - cj;
            if (ci < i0 || ci > i1) continue;
            const k = `${ci},${cj}`;
            const o = occ.get(k);
            if (o) {
                if (drawn.has(o.p)) continue;
                // draw a multi-cell piece when its first cell comes up
                drawn.add(o.p);
                const el = await loadImg(o.p.img.src);
                if (!el) continue;
                const at = getImageDrawPos({ ...o.p.img, gridX: o.p.gx, gridY: o.p.gy, heightLevel: 0 }, cellW, cellH);
                ctx.drawImage(el, Math.round(at.x + ox), Math.round(at.y + oy));
                count++;
                continue;
            }
            const isWater = cls.get(k) ?? false;
            const pool = isWater ? waterTiles : clearTiles;
            if (pool.length === 0) continue;
            const t = pool[Math.floor(r() * pool.length)];
            const el = await loadImg(t.src);
            if (!el) continue;
            const at = getImageDrawPos({ ...t, gridX: ci, gridY: cj, heightLevel: 0 }, cellW, cellH);
            ctx.drawImage(el, Math.round(at.x + ox), Math.round(at.y + oy));
            count++;
        }
    }
    return { canvas, missing, placed: count };
}
