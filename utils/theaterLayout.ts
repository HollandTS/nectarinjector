/**
 * Theater Forge layouts (the "puzzles"): where every vanilla file sits so LATs, shores, roads and
 * cliffs fit together like on a real map. The templates come from Theater Forge
 * (public/data/layouts/<module>_template.json). Each entry stores the Blender world position of the
 * centre of the file's anchor tile (its first tile: lowest row, then lowest column). Theater Forge
 * uses 2 Blender units per cell, tile (tx, ty) at world (tx*2, -ty*2), and the same 2:1 iso screen
 * projection as Nectar, so: iso i = X / 2, iso j = -Y / 2.
 *
 * Templates can be wider than the canvas, so the pieces are split into "clusters" (files that touch
 * each other) and the clusters are packed in rows. Inside a cluster every tile keeps its exact
 * place, so the puzzle look stays. Files a template does not have go in rows after the clusters.
 */
import type { CanvasImage } from '../types';
import { getImageDrawPos, isoToScreen, screenToIso } from './geoUtils';

export interface LayoutEntry {
    anchor: [number, number];
    world: [number, number, number];
}

export type LayoutFiles = Record<string, LayoutEntry>;

export const LAYOUT_TEMPLATES = ['ground', 'water', 'roads', 'slopes', 'cliffs'] as const;
export type LayoutTemplateName = typeof LAYOUT_TEMPLATES[number];

const layoutCache = new Map<string, Promise<LayoutFiles>>();

export function loadLayoutTemplate(name: LayoutTemplateName): Promise<LayoutFiles> {
    let p = layoutCache.get(name);
    if (!p) {
        const base = (import.meta as any).env?.BASE_URL ?? '/';
        p = fetch(`${base}data/layouts/${name}_template.json`)
            .then(r => {
                if (!r.ok) throw new Error(`layout ${name}: ${r.status}`);
                return r.json();
            })
            .then((d: any) => {
                const out: LayoutFiles = {};
                for (const [k, v] of Object.entries(d.files || {})) out[k.toLowerCase()] = v as LayoutEntry;
                return out;
            });
        p.catch(() => layoutCache.delete(name));
        layoutCache.set(name, p);
    }
    return p;
}

export async function loadAllLayoutTemplates(): Promise<Record<LayoutTemplateName, LayoutFiles>> {
    const out: any = {};
    await Promise.all(LAYOUT_TEMPLATES.map(async n => {
        try { out[n] = await loadLayoutTemplate(n); } catch { out[n] = {}; }
    }));
    return out;
}

/** Template to try first for a module (other templates are still used for files this one lacks). */
export function templateForModule(moduleId?: string): LayoutTemplateName | null {
    switch (moduleId) {
        case 'ground': return 'ground';
        case 'water': return 'water';
        case 'roads': return 'roads';
        case 'slopes': return 'slopes';
        case 'cliffs': return 'cliffs';
        default: return null;
    }
}

interface Cell { col: number; row: number; height: number; }

function cellsOf(img: CanvasImage): Cell[] {
    if (img.tmpCells && img.tmpCells.length > 0) return img.tmpCells;
    return [{ col: 0, row: 0, height: 0 }];
}

function anchorCellOf(img: CanvasImage): Cell {
    const cells = cellsOf(img);
    let best = cells[0];
    for (const c of cells) {
        if (c.row < best.row || (c.row === best.row && c.col < best.col)) best = c;
    }
    return best;
}

function minHeightOf(img: CanvasImage): number {
    let h = Infinity;
    for (const c of cellsOf(img)) h = Math.min(h, c.height || 0);
    return h === Infinity ? 0 : h;
}

export interface PixelBox { x0: number; y0: number; x1: number; y1: number; }

export function imagePixelBox(img: CanvasImage, cellW: number, cellH: number): PixelBox {
    const p = getImageDrawPos(img, cellW, cellH);
    const x = p.x + (img.offsetX || 0);
    const y = p.y + (img.offsetY || 0);
    return { x0: x, y0: y, x1: x + (img.width || cellW), y1: y + (img.height || cellH) };
}

export function groupPixelBox(images: CanvasImage[], cellW: number, cellH: number): PixelBox | null {
    if (images.length === 0) return null;
    const b: PixelBox = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const img of images) {
        const r = imagePixelBox(img, cellW, cellH);
        b.x0 = Math.min(b.x0, r.x0); b.y0 = Math.min(b.y0, r.y0);
        b.x1 = Math.max(b.x1, r.x1); b.y1 = Math.max(b.y1, r.y1);
    }
    return b;
}

/**
 * Integer grid step (di, dj) that moves a picture by at least (dx, dy) pixels when both are >= 0,
 * or by at most when negative. Moving i+1/j-1 shifts by one cell width to the right; i+1/j+1 shifts
 * by one cell height down, so whole-cell moves keep every tile on the grid.
 */
export function gridStepForShift(dx: number, dy: number, cellW: number, cellH: number, mode: 'ceil' | 'round' = 'round'): { di: number; dj: number } {
    const f = mode === 'ceil' ? Math.ceil : Math.round;
    // half-cell steps: a = di - dj (in W/2 units), b = di + dj (in H/2 units), a and b must share parity
    let a = f(dx / (cellW / 2) - 1e-6);
    let b = f(dy / (cellH / 2) - 1e-6);
    if (((a + b) % 2 + 2) % 2 !== 0) b += 1;
    return { di: (a + b) / 2, dj: (b - a) / 2 };
}

function shiftImages(images: CanvasImage[], di: number, dj: number): CanvasImage[] {
    if (di === 0 && dj === 0) return images;
    return images.map(img => ({ ...img, gridX: img.gridX + di, gridY: img.gridY + dj }));
}

/** Groups images whose cells touch (also corner to corner) into clusters. */
export function clusterImages(images: CanvasImage[], keyOf?: (img: CanvasImage) => string, radius = 1): CanvasImage[][] {
    const parent = images.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const unite = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };
    const owner = new Map<string, number>();
    const cellKey = (i: number, j: number, k: string) => `${k}|${i},${j}`;
    images.forEach((img, idx) => {
        const k = keyOf ? keyOf(img) : '';
        for (const c of cellsOf(img)) {
            const ci = img.gridX + c.col, cj = img.gridY + c.row;
            for (let di = -radius; di <= radius; di++) for (let dj = -radius; dj <= radius; dj++) {
                const o = owner.get(cellKey(ci + di, cj + dj, k));
                if (o !== undefined) unite(o, idx);
            }
        }
        for (const c of cellsOf(img)) owner.set(cellKey(img.gridX + c.col, img.gridY + c.row, k), idx);
    });
    const groups = new Map<number, CanvasImage[]>();
    images.forEach((img, idx) => {
        const r = find(idx);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r)!.push(img);
    });
    return [...groups.values()];
}

/**
 * Packs clusters into a strip no wider than maxWidth pixels (skyline packing: each group goes to
 * the highest free spot it fits in), each moved only by whole grid cells. Returns the moved images
 * with the top-left of the result near pixel (0, 0).
 */
export function packClusters(clusters: CanvasImage[][], cellW: number, cellH: number, maxWidth: number, gap = 8): CanvasImage[] {
    const out: CanvasImage[] = [];
    // skyline: sorted segments covering [0, maxWidth), each with the lowest free y
    let sky: { x: number; w: number; y: number }[] = [{ x: 0, w: maxWidth, y: 0 }];
    const slackX = cellW / 2, slackY = cellH; // whole-cell snapping can push a group this far
    for (const cluster of clusters) {
        const box = groupPixelBox(cluster, cellW, cellH);
        if (!box) continue;
        const w = Math.min(maxWidth, box.x1 - box.x0 + slackX + gap);
        const h = box.y1 - box.y0 + slackY + gap;
        let best: { x: number; y: number } | null = null;
        for (let i = 0; i < sky.length; i++) {
            const x = sky[i].x;
            if (x + w > maxWidth + 1e-6 && x > 0) break;
            let y = 0, k = i, covered = 0;
            while (k < sky.length && covered < w) {
                y = Math.max(y, sky[k].y);
                covered = sky[k].x + sky[k].w - x;
                k++;
            }
            if (!best || y < best.y - 1e-6) best = { x, y };
        }
        if (!best) best = { x: 0, y: Math.max(...sky.map(sg => sg.y)) };
        const step = gridStepForShift(best.x - box.x0, best.y - box.y0, cellW, cellH, 'ceil');
        const moved = shiftImages(cluster, step.di, step.dj);
        out.push(...moved);
        // raise the skyline over [best.x, best.x + w)
        const x0 = best.x, x1 = Math.min(maxWidth, best.x + w), top = best.y + h;
        const next: { x: number; w: number; y: number }[] = [];
        for (const sg of sky) {
            const a = sg.x, b = sg.x + sg.w;
            if (b <= x0 || a >= x1) { next.push(sg); continue; }
            if (a < x0) next.push({ x: a, w: x0 - a, y: sg.y });
            if (b > x1) next.push({ x: x1, w: b - x1, y: sg.y });
        }
        next.push({ x: x0, w: x1 - x0, y: top });
        next.sort((p, q) => p.x - q.x);
        // merge neighbours at the same height
        sky = [];
        for (const sg of next) {
            const last = sky[sky.length - 1];
            if (last && Math.abs(last.y - sg.y) < 1e-6 && Math.abs(last.x + last.w - sg.x) < 1e-6) last.w += sg.w;
            else sky.push({ ...sg });
        }
    }
    return out;
}

export interface LayoutResult {
    images: CanvasImage[];
    byTemplate: number;
    inRows: number;
    width: number;
    height: number;
}

/** File name without folder or extension, lower case: cliff01.tem, CLIFF01.SNO and cliff01.png all give cliff01. */
export function layoutStem(name: string): string {
    const base = (name || '').split(/[\\/]/).pop() || '';
    return base.toLowerCase().replace(/\.[a-z0-9]+$/, '');
}

function stemMaps(templates: Partial<Record<LayoutTemplateName, LayoutFiles>>): Partial<Record<LayoutTemplateName, Map<string, LayoutEntry>>> {
    const out: Partial<Record<LayoutTemplateName, Map<string, LayoutEntry>>> = {};
    for (const t of LAYOUT_TEMPLATES) {
        const files = templates[t];
        if (!files) continue;
        const m = new Map<string, LayoutEntry>();
        for (const [k, v] of Object.entries(files)) m.set(layoutStem(k), v);
        out[t] = m;
    }
    return out;
}

export const LAYOUT_PRESET_LABELS: Record<LayoutTemplateName, string> = {
    ground: 'Ground + LATs', water: 'Water and shores', roads: 'Roads', slopes: 'Slopes', cliffs: 'Cliffs',
};

/** For each puzzle: how many of its files are among these tiles (matched by file name, any extension). */
export function countPresetMatches(images: CanvasImage[], templates: Partial<Record<LayoutTemplateName, LayoutFiles>>): { id: LayoutTemplateName; label: string; matched: number; total: number }[] {
    const stems = stemMaps(templates);
    const have = new Set(images.map(i => layoutStem(i.name || '')));
    return LAYOUT_TEMPLATES.map(t => {
        const m = stems[t];
        let matched = 0;
        if (m) for (const k of m.keys()) if (have.has(k)) matched++;
        return { id: t, label: LAYOUT_PRESET_LABELS[t], matched, total: m ? m.size : 0 };
    });
}

/** The tiles that a puzzle has a place for. */
export function tilesForPreset(images: CanvasImage[], templates: Partial<Record<LayoutTemplateName, LayoutFiles>>, t: LayoutTemplateName): CanvasImage[] {
    const m = stemMaps(templates)[t];
    if (!m) return [];
    return images.filter(i => m.has(layoutStem(i.name || '')));
}

/**
 * Puts loaded stock tiles where the Theater Forge templates have them. Tiles get their exact
 * heights (lockHeight) so cliffs and slopes keep their levels when dropped.
 */
export function applyTheaterLayout(
    images: CanvasImage[],
    templates: Partial<Record<LayoutTemplateName, LayoutFiles>>,
    preferred: LayoutTemplateName | null,
    cellW: number,
    cellH: number,
    maxWidth: number,
    maxHeight: number = Infinity
): LayoutResult {
    const order: LayoutTemplateName[] = preferred ? [preferred, ...LAYOUT_TEMPLATES.filter(t => t !== preferred)] : [...LAYOUT_TEMPLATES];
    const placed: { img: CanvasImage; tpl: string }[] = [];
    const rest: CanvasImage[] = [];
    const stems = stemMaps(templates);
    for (const img of images) {
        const key = layoutStem(img.name || '');
        let hit: { e: LayoutEntry; tpl: LayoutTemplateName } | null = null;
        for (const t of order) {
            const e = stems[t]?.get(key);
            if (e) { hit = { e, tpl: t }; break; }
        }
        if (!hit) { rest.push(img); continue; }
        const a = anchorCellOf(img);
        const I = Math.round(hit.e.world[0] / 2);
        const J = Math.round(-hit.e.world[1] / 2);
        placed.push({
            tpl: hit.tpl,
            img: { ...img, gridX: I - a.col, gridY: J - a.row, heightLevel: minHeightOf(img), lockHeight: true },
        });
    }

    // One block per template when it fits (exactly Theater Forge's arrangement); a template wider
    // than the canvas is split into groups of nearby pieces (one free cell still counts as near).
    const buildClusters = (split: boolean): CanvasImage[][] => {
        const clusters: CanvasImage[][] = [];
        for (const t of order) {
            const imgs = placed.filter(p => p.tpl === t).map(p => p.img);
            if (imgs.length === 0) continue;
            const box = groupPixelBox(imgs, cellW, cellH)!;
            if (!split && box.x1 - box.x0 <= maxWidth) {
                clusters.push(imgs);
            } else {
                const parts = clusterImages(imgs, undefined, 2);
                parts.sort((a, b) => b.length - a.length);
                clusters.push(...parts);
            }
        }
        return clusters;
    };

    // Files with no template position: one group per file, in set order, with height kept.
    const restClusters = rest.map(img => [{ ...img, gridX: 0, gridY: 0, heightLevel: minHeightOf(img), lockHeight: true }]);

    let packed = packClusters([...buildClusters(false), ...restClusters], cellW, cellH, maxWidth);
    let box = groupPixelBox(packed, cellW, cellH);
    if (box && box.y1 - box.y0 > maxHeight) {
        // Too tall: try again with the templates split into smaller groups and keep the shorter one.
        const alt = packClusters([...buildClusters(true), ...restClusters], cellW, cellH, maxWidth);
        const altBox = groupPixelBox(alt, cellW, cellH);
        if (altBox && altBox.y1 - altBox.y0 < box.y1 - box.y0) { packed = alt; box = altBox; }
    }
    return {
        images: packed,
        byTemplate: placed.length,
        inRows: rest.length,
        width: box ? box.x1 - box.x0 : 0,
        height: box ? box.y1 - box.y0 : 0,
    };
}

/**
 * Where to drop held tiles so the cursor is at the middle of the group and the whole group stays
 * on the canvas (as far as it fits). Returns the anchor added to every held tile's gridX/gridY.
 */
export function heldAnchorForCursor(
    held: CanvasImage[],
    cursorX: number,
    cursorY: number,
    cellW: number,
    cellH: number,
    canvasW: number,
    canvasH: number,
    margin = 4
): { anchorGridX: number; anchorGridY: number } {
    const box = groupPixelBox(held, cellW, cellH);
    if (!box) return { anchorGridX: 0, anchorGridY: 0 };
    // Cell under the cursor (same rounding as the rest of the app).
    const iso = screenToIso(cursorX, cursorY, cellW, cellH);
    const ci = Math.round(iso.i), cj = Math.round(iso.j);
    // First tile's first cell, and how far the middle of the group is from it.
    const first = held[0];
    const fc = anchorCellOf(first);
    const fi = first.gridX + fc.col, fj = first.gridY + fc.row;
    const fp = isoToScreen(fi, fj, cellW, cellH);
    const midX = (box.x0 + box.x1) / 2, midY = (box.y0 + box.y1) / 2;
    const d = gridStepForShift(midX - fp.x, midY - (fp.y + cellH / 2), cellW, cellH, 'round');
    const di = ci - d.di - fi;
    const dj = cj - d.dj - fj;
    const clamped = clampStep(box, di, dj, cellW, cellH, canvasW, canvasH, margin);
    return { anchorGridX: clamped.di, anchorGridY: clamped.dj };
}

/** Adds whole-cell moves to (di, dj) until the box is inside the canvas (top-left wins if too big). */
export function clampStep(box: PixelBox, di: number, dj: number, cellW: number, cellH: number, canvasW: number, canvasH: number, margin = 4): { di: number; dj: number } {
    const at = (a: number, b: number) => {
        const dx = (a - b) * cellW / 2, dy = (a + b) * cellH / 2;
        return { x0: box.x0 + dx, y0: box.y0 + dy, x1: box.x1 + dx, y1: box.y1 + dy };
    };
    for (let guard = 0; guard < 8; guard++) {
        const b = at(di, dj);
        let sx = 0, sy = 0;
        if (b.x1 > canvasW - margin) sx = -Math.ceil((b.x1 - (canvasW - margin)) / cellW);
        if (b.x0 + sx * cellW < margin) sx += Math.ceil((margin - (b.x0 + sx * cellW)) / cellW);
        if (b.y1 > canvasH - margin) sy = -Math.ceil((b.y1 - (canvasH - margin)) / cellH);
        if (b.y0 + sy * cellH < margin) sy += Math.ceil((margin - (b.y0 + sy * cellH)) / cellH);
        if (sx === 0 && sy === 0) break;
        di += sx + sy;
        dj += sy - sx;
    }
    return { di, dj };
}

/** Count of tiles that stick out of the canvas. */
export function countOffCanvas(images: CanvasImage[], cellW: number, cellH: number, canvasW: number, canvasH: number): number {
    let n = 0;
    for (const img of images) {
        const b = imagePixelBox(img, cellW, cellH);
        if (b.x0 < 0 || b.y0 < 0 || b.x1 > canvasW || b.y1 > canvasH) n++;
    }
    return n;
}

/**
 * Moves all tiles back onto the canvas. If they fit as one block the whole block moves (nothing
 * changes between tiles); otherwise groups of touching tiles are packed in rows.
 */
export function bringImagesOnCanvas(images: CanvasImage[], cellW: number, cellH: number, canvasW: number, canvasH: number, margin = 8): { images: CanvasImage[]; repacked: boolean; fits: boolean } {
    const box = groupPixelBox(images, cellW, cellH);
    if (!box) return { images, repacked: false, fits: true };
    const w = box.x1 - box.x0, h = box.y1 - box.y0;
    if (w <= canvasW - 2 * margin && h <= canvasH - 2 * margin) {
        const midTarget = gridStepForShift(canvasW / 2 - (box.x0 + box.x1) / 2, canvasH / 2 - (box.y0 + box.y1) / 2, cellW, cellH, 'round');
        const c = clampStep(box, midTarget.di, midTarget.dj, cellW, cellH, canvasW, canvasH, margin);
        return { images: shiftImages(images, c.di, c.dj), repacked: false, fits: true };
    }
    const clusters = clusterImages(images);
    clusters.sort((a, b) => b.length - a.length);
    let packed = packClusters(clusters, cellW, cellH, canvasW - 2 * margin);
    const pb = groupPixelBox(packed, cellW, cellH)!;
    const s = gridStepForShift(margin - pb.x0, margin - pb.y0, cellW, cellH, 'ceil');
    packed = shiftImages(packed, s.di, s.dj);
    const fb = groupPixelBox(packed, cellW, cellH)!;
    // keep original order of images
    const byId = new Map(packed.map(p => [p.id, p]));
    return { images: images.map(i => byId.get(i.id) || i), repacked: true, fits: fb.y1 <= canvasH && fb.x1 <= canvasW };
}

// ---------------------------------------------------------------- tile lines (cell borders + cliff rims)
export interface CliffLineInfo { lines: [number, number][][]; hi: number; lo: number; }
let cliffLinesPromise: Promise<Record<string, CliffLineInfo>> | null = null;

/** Theater Forge's cliff rim lines per file, in TMP corner coordinates (corner (x, y) = top point of cell (x, y)). */
export function loadCliffLines(): Promise<Record<string, CliffLineInfo>> {
    if (!cliffLinesPromise) {
        const base = (import.meta as any).env?.BASE_URL ?? '/';
        cliffLinesPromise = fetch(`${base}data/tf/cliff_lines.json`)
            .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
            .then((d: any) => {
                const out: Record<string, CliffLineInfo> = {};
                for (const [k, v] of Object.entries<any>(d.files || {})) out[k.toLowerCase()] = { lines: v.lines || [], hi: v.hi || 0, lo: v.lo || 0 };
                return out;
            });
        cliffLinesPromise.catch(() => { cliffLinesPromise = null; });
    }
    return cliffLinesPromise;
}

export interface TileLineShapes {
    cells: string[];      // SVG polygon point lists, one per cell
    rims: string[];       // SVG polyline point lists (cliff rims)
}

/** Outlines of every cell of every tile (at its height) and the cliff rim lines, in canvas pixels. */
export function buildTileLineShapes(images: CanvasImage[], cellW: number, cellH: number, cliffLines: Record<string, CliffLineInfo> | null): TileLineShapes {
    const cells: string[] = [];
    const rims: string[] = [];
    const hw = cellW / 2, hh = cellH / 2;
    for (const img of images) {
        if (!img.tmpCells || img.tmpCells.length === 0) continue;
        const minH = minHeightOf(img);
        const lift = (h: number) => (h - minH + (img.heightLevel || 0)) * hh;
        const ox = img.offsetX || 0, oy = img.offsetY || 0;
        for (const c of img.tmpCells) {
            const p = isoToScreen(img.gridX + c.col, img.gridY + c.row, cellW, cellH);
            const x = p.x + ox, y = p.y + oy - lift(c.height || 0);
            cells.push(`${x},${y} ${x + hw},${y + hh} ${x},${y + cellH} ${x - hw},${y + hh}`);
        }
        if (cliffLines) {
            const key = (img.name || '').toLowerCase().replace(/\.[a-z0-9]+$/, '');
            const info = cliffLines[key];
            if (info) {
                for (const line of info.lines) {
                    const pts = line.map(([cx, cy]) => {
                        const p = isoToScreen(img.gridX + cx, img.gridY + cy, cellW, cellH);
                        return `${p.x + ox},${p.y + oy - lift(info.hi)}`;
                    });
                    if (pts.length > 1) rims.push(pts.join(' '));
                }
            }
        }
    }
    return { cells, rims };
}
