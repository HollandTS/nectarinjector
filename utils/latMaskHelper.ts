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

export function buildLatMaskPalette(palette: PaletteColor[]): PaletteColor[] {
    const out: PaletteColor[] = [];
    for (let i = 0; i < 256; i++) {
        const c = palette[i] || { r: 0, g: 0, b: 0 };
        out.push({ r: c.r, g: c.g, b: c.b });
    }
    out[LAT_NEW_GROUND_INDEX] = { r: LAT_KEY_A.r, g: LAT_KEY_A.g, b: LAT_KEY_A.b };
    out[LAT_BASE_GROUND_INDEX] = { r: LAT_KEY_B.r, g: LAT_KEY_B.g, b: LAT_KEY_B.b };
    return out;
}

/** Renders the LAT template with the fixed key colours (same size/offsets as the normal render). */
export function renderLatMaskSrc(parsed: TmpFile, palette: PaletteColor[]): string {
    return renderTmpToPng(parsed, buildLatMaskPalette(palette)).src;
}

/**
 * True for a LAT template file: every tile only uses index 0 (empty), 96 and 127, and index
 * 127 or 96 is present. Lets a LAT template dropped on the canvas get its mask too.
 */
export function isLatTemplateTmp(parsed: TmpFile): boolean {
    let seen = false;
    for (const tile of parsed.tiles || []) {
        if (!tile || !tile.data) continue;
        const d = tile.data;
        for (let i = 0; i < d.length; i++) {
            const v = d[i];
            if (v === 0) continue;
            if (v !== LAT_NEW_GROUND_INDEX && v !== LAT_BASE_GROUND_INDEX) return false;
            seen = true;
        }
    }
    return seen;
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
