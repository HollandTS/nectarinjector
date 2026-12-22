/**
 * Live map preview (Phase 3): a small random map built from the tiles on the canvas, with the
 * same LAT rule as the game (and Theater Forge's preview): a cell of the set's ground that touches
 * clear on some sides gets LAT tile (bitmask + 1), where the bits are the clear sides:
 * 1 = north (ty - 1), 2 = east (tx + 1), 4 = south (ty + 1), 8 = west (tx - 1).
 * A ground cell with no clear neighbour gets the set's full tile, a clear cell a clear tile.
 * Random copies (a, b, c ...) are mixed in, so you see how the set repeats on a real map.
 */
import type { CanvasImage } from '../types';
import { getImageDrawPos } from './geoUtils';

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
