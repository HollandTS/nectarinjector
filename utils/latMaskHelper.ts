import type { CanvasImage, MaskGroup, RgbaColor } from '../types';
import type { TmpFile } from './formats';
import type { PaletteColor } from './westwoodPaletteParser';
import { renderTmpToPng } from './westwoodTmpParser';

/**
 * Palette-independent LAT masks ("paint by numbers", first step).
 *
 * The LAT template files only use two palette indices: 96 = the new ground (the part that
 * gets the LAT texture) and 127 = the base ground. Before, those indices were turned into
 * the palette's RGB colours and you had to pick them again with the eyedropper, which broke
 * whenever another palette was loaded or the two colours were close.
 *
 * Now every LAT tile also keeps a hidden mask picture where index 96 is always KEY_A and
 * index 127 is always KEY_B. The injection bake and the eyedropper/lasso read this mask, so
 * the two injection groups can be filled automatically, never depend on the palette, and
 * you can inject again and again (the mask never changes, only the visible tile does).
 */
export const LAT_NEW_GROUND_INDEX = 96;
export const LAT_BASE_GROUND_INDEX = 127;

export const LAT_KEY_A: RgbaColor = { r: 0, g: 255, b: 0, a: 1 };   // new ground (index 96)
export const LAT_KEY_B: RgbaColor = { r: 255, g: 0, b: 255, a: 1 }; // base ground (index 127)

export function buildLatMaskPalette(
    palette: PaletteColor[],
    newIndex: number = LAT_NEW_GROUND_INDEX,
    baseIndex: number = LAT_BASE_GROUND_INDEX
): PaletteColor[] {
    const out: PaletteColor[] = [];
    for (let i = 0; i < 256; i++) {
        const c = palette[i] || { r: 0, g: 0, b: 0 };
        out.push({ r: c.r, g: c.g, b: c.b });
    }
    out[newIndex] = { r: LAT_KEY_A.r, g: LAT_KEY_A.g, b: LAT_KEY_A.b };
    out[baseIndex] = { r: LAT_KEY_B.r, g: LAT_KEY_B.g, b: LAT_KEY_B.b };
    return out;
}

/** Renders the LAT template with the fixed key colours (same size/offsets as the normal render). */
export function renderLatMaskSrc(
    parsed: TmpFile,
    palette: PaletteColor[],
    newIndex: number = LAT_NEW_GROUND_INDEX,
    baseIndex: number = LAT_BASE_GROUND_INDEX
): string {
    return renderTmpToPng(parsed, buildLatMaskPalette(palette, newIndex, baseIndex)).src;
}

/** Counts the non-empty palette indices used by a TMP's base diamonds. */
export function countTmpIndices(parsed: TmpFile): Map<number, number> {
    const counts = new Map<number, number>();
    for (const tile of parsed.tiles || []) {
        if (!tile || !tile.data) continue;
        const d = tile.data;
        for (let i = 0; i < d.length; i++) {
            const v = d[i];
            if (v === 0) continue;
            counts.set(v, (counts.get(v) || 0) + 1);
        }
    }
    return counts;
}

/**
 * Finds the two LAT indices of a set of LAT template files: the new-ground index is the one
 * that fills the solid "green" tiles; the base index is the other one used by the LAT tiles.
 * Falls back to the vanilla 96 / 127.
 */
export function detectLatIndices(files: { name: string; parsed: TmpFile }[]): { newIndex: number; baseIndex: number } {
    const solid = new Map<number, number>();
    const all = new Map<number, number>();
    for (const f of files) {
        const c = countTmpIndices(f.parsed);
        const isSolid = /^green|^clear|^sandy|^ruff|^blue|^pvclr/i.test(f.name) && c.size === 1;
        c.forEach((n, idx) => {
            all.set(idx, (all.get(idx) || 0) + n);
            if (isSolid) solid.set(idx, (solid.get(idx) || 0) + n);
        });
    }
    if (all.has(LAT_NEW_GROUND_INDEX) && all.has(LAT_BASE_GROUND_INDEX)) {
        return { newIndex: LAT_NEW_GROUND_INDEX, baseIndex: LAT_BASE_GROUND_INDEX };
    }
    const byCount = (m: Map<number, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
    const newIndex = byCount(solid)[0] ?? byCount(all)[0] ?? LAT_NEW_GROUND_INDEX;
    const baseIndex = byCount(all).find(i => i !== newIndex) ?? LAT_BASE_GROUND_INDEX;
    return { newIndex, baseIndex };
}

/**
 * A LAT template file: its tiles use one or two palette indices and nothing else.
 * Returns the indices to use for group A (new ground) and group B (base), or null.
 */
export function latIndicesForTmp(parsed: TmpFile, palette: PaletteColor[]): { newIndex: number; baseIndex: number } | null {
    const c = countTmpIndices(parsed);
    if (c.size === 0 || c.size > 2) return null;
    const keys = [...c.keys()];
    if (c.size === 2 && keys.includes(LAT_NEW_GROUND_INDEX) && keys.includes(LAT_BASE_GROUND_INDEX)) {
        return { newIndex: LAT_NEW_GROUND_INDEX, baseIndex: LAT_BASE_GROUND_INDEX };
    }
    if (c.size === 1) {
        // A solid tile: only vanilla LAT index numbers make it a template.
        if (keys[0] === LAT_NEW_GROUND_INDEX) return { newIndex: LAT_NEW_GROUND_INDEX, baseIndex: LAT_BASE_GROUND_INDEX };
        if (keys[0] === LAT_BASE_GROUND_INDEX) return { newIndex: LAT_NEW_GROUND_INDEX, baseIndex: LAT_BASE_GROUND_INDEX };
        return null;
    }
    // Two other indices (for example a black/white template): brighter = new ground.
    const lum = (i: number) => { const p = palette[i] || { r: 0, g: 0, b: 0 }; return 0.299 * p.r + 0.587 * p.g + 0.114 * p.b; };
    const [i0, i1] = keys;
    return lum(i0) >= lum(i1) ? { newIndex: i0, baseIndex: i1 } : { newIndex: i1, baseIndex: i0 };
}

export function hasLatMask(image: Pick<CanvasImage, 'injectionMaskSrc'>): boolean {
    return typeof image.injectionMaskSrc === 'string' && image.injectionMaskSrc.length > 0;
}

/** True when a group's colours are exactly one of the LAT key colours. */
const isKeyGroup = (g: MaskGroup | undefined, key: RgbaColor) =>
    !!g && g.colors.length > 0 && g.colors.every(c => c.r === key.r && c.g === key.g && c.b === key.b);

export function groupsAreLatGroups(groups: MaskGroup[] | undefined): boolean {
    if (!groups || groups.length < 2) return false;
    return isKeyGroup(groups[0], LAT_KEY_A) && isKeyGroup(groups[1], LAT_KEY_B);
}

export function groupsAreEmpty(groups: MaskGroup[] | undefined): boolean {
    return !groups || groups.length === 0 || groups.every(g => !g.colors || g.colors.length === 0);
}

/**
 * Group A = the new ground (gets the layer of group A), group B = the base ground.
 * Any extra groups and the chosen target layers are kept.
 */
export function makeLatMaskGroups(existing: MaskGroup[] | undefined): MaskGroup[] {
    const prev = existing || [];
    const a: MaskGroup = { ...(prev[0] || { id: 'group-a' }), colors: [{ ...LAT_KEY_A }], tolerance: 2 } as MaskGroup;
    const b: MaskGroup = { ...(prev[1] || { id: 'group-b' }), colors: [{ ...LAT_KEY_B }], tolerance: 2 } as MaskGroup;
    if (!a.id) a.id = 'group-a';
    if (!b.id) b.id = 'group-b';
    return [a, b, ...prev.slice(2)];
}

const maskImageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadMaskImage(src: string): Promise<HTMLImageElement | null> {
    let p = maskImageCache.get(src);
    if (!p) {
        p = new Promise(resolve => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
        maskImageCache.set(src, p);
        if (maskImageCache.size > 512) {
            const first = maskImageCache.keys().next().value;
            if (first) maskImageCache.delete(first);
        }
    }
    return p;
}

/** Reads the mask colour under a point of the tile (x, y in tile pixels, flips applied). */
export async function sampleLatMaskPixel(image: CanvasImage, x: number, y: number): Promise<RgbaColor | null> {
    if (!image.injectionMaskSrc) return null;
    const img = await loadMaskImage(image.injectionMaskSrc);
    if (!img) return null;
    let px = Math.floor(x);
    let py = Math.floor(y);
    if (image.flipH) px = image.width - 1 - px;
    if (image.flipV) py = image.height - 1 - py;
    if (px < 0 || py < 0 || px >= img.width || py >= img.height) return null;
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, px, py, 1, 1, 0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    if (d[3] < 10) return null;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
}

/**
 * Makes a LAT mask from a tile picture that has two tones, such as your own black/white LAT
 * templates or a two-colour PNG. The brighter tone becomes group A (new ground), the darker
 * tone group B (base ground); use swapLatMask to turn that around.
 * Returns null when the tile has more than two clear tones.
 */
export async function buildLatMaskFromTwoToneImage(src: string): Promise<string | null> {
    const img = await loadMaskImage(src);
    if (!img) return null;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;

    let minL = 255, maxL = 0, maxSat = 0;
    const distinct = new Set<number>();
    for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 64) continue;
        const r = px[i], g = px[i + 1], b = px[i + 2];
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        minL = Math.min(minL, l);
        maxL = Math.max(maxL, l);
        maxSat = Math.max(maxSat, Math.max(r, g, b) - Math.min(r, g, b));
        if (distinct.size <= 3) distinct.add((r << 16) | (g << 8) | b);
    }
    if (maxL - minL < 24) return null;           // one tone only: not a LAT template
    const grayscale = maxSat <= 40;
    if (!grayscale && distinct.size > 2) return null;
    const mid = (minL + maxL) / 2;
    for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 64) { px[i + 3] = 0; continue; }
        const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        const key = l >= mid ? LAT_KEY_A : LAT_KEY_B;
        px[i] = key.r; px[i + 1] = key.g; px[i + 2] = key.b; px[i + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
    return c.toDataURL('image/png');
}

/** Swaps group A and group B in a LAT mask (green <-> magenta). */
export async function swapLatMask(maskSrc: string): Promise<string | null> {
    const img = await loadMaskImage(maskSrc);
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 10) continue;
        const isA = px[i] === LAT_KEY_A.r && px[i + 1] === LAT_KEY_A.g && px[i + 2] === LAT_KEY_A.b;
        const isB = px[i] === LAT_KEY_B.r && px[i + 1] === LAT_KEY_B.g && px[i + 2] === LAT_KEY_B.b;
        const key = isA ? LAT_KEY_B : isB ? LAT_KEY_A : null;
        if (key) { px[i] = key.r; px[i + 1] = key.g; px[i + 2] = key.b; }
    }
    ctx.putImageData(data, 0, 0);
    return c.toDataURL('image/png');
}
