/**
 * Gap-free iso tiling without stretching the texture.
 *
 * Each repeat of a tiled layer is a rotated square. Drawn at its exact size, canvas
 * anti-aliasing leaves faint see-through lines between repeats; the old fix drew every repeat
 * 1-5% too big, which hides a sliver of each repeat and breaks seamless textures.
 *
 * Instead we draw each repeat at its exact size PLUS a small border taken from the texture's
 * own wrap-around (the next repeat's content). The overlap then shows the same pixels the
 * neighbour shows, so there are no gaps and a seamless texture stays seamless.
 */
type Src = HTMLImageElement | HTMLCanvasElement;

interface Padded {
    canvas: HTMLCanvasElement;
    margin: number;
    w: number;
    h: number;
}

const cache = new WeakMap<object, Padded>();

export const WRAP_MARGIN_FRACTION = 0.04;

export function getWrapPaddedSource(src: Src, marginFraction: number = WRAP_MARGIN_FRACTION): Padded | null {
    const w = (src as HTMLImageElement).naturalWidth || src.width;
    const h = (src as HTMLImageElement).naturalHeight || src.height;
    if (!w || !h) return null;
    const margin = Math.max(2, Math.ceil(Math.max(w, h) * marginFraction));
    const hit = cache.get(src);
    if (hit && hit.w === w && hit.h === h && hit.margin === margin) return hit;

    const canvas = document.createElement('canvas');
    canvas.width = w + margin * 2;
    canvas.height = h + margin * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            ctx.drawImage(src, margin + dx * w, margin + dy * h, w, h);
        }
    }
    const padded = { canvas, margin, w, h };
    cache.set(src, padded);
    return padded;
}

/**
 * Draws `src` as a square of exact size `size` centred on the current origin, with a
 * wrap-around border so neighbouring repeats overlap with matching pixels.
 * Returns false if the source is not ready (caller should use its old drawing path).
 */
export function drawWrapPaddedSquare(ctx: CanvasRenderingContext2D, src: Src, size: number): boolean {
    const padded = getWrapPaddedSource(src);
    if (!padded) return false;
    const sx = size / padded.w;
    const sy = size / padded.h;
    const mx = padded.margin * sx;
    const my = padded.margin * sy;
    ctx.drawImage(padded.canvas, -size / 2 - mx, -size / 2 - my, size + mx * 2, size + my * 2);
    return true;
}
