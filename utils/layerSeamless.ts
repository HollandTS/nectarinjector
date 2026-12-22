/**
 * Seamless maker for a repeating layer's own texture (square or rectangular picture that repeats
 * in every cell). Works on the picture itself, so every place the layer is used (injection, Paint,
 * 3D planes) gets the seamless version.
 *
 * Steps (each one optional):
 * 1. Even out light: divides out the large, soft light and colour changes (a dark corner, a
 *    bright side) that make a repeat show as a lattice.
 * 2. Edge fix: the borders are replaced by a copy of the picture moved by half its size, which
 *    has no seam there. Big shapes are blended smoothly; the fine grain is taken whole from one copy
 *    or the other in small irregular patches, so the band never looks like a blurry double image.
 *    "Mirror" uses a mirrored copy instead (always seamless, can look symmetric).
 * 3. Edge colour match: pulls the colour of the four border bands to the picture's average.
 */
export interface LayerSeamlessSettings {
    edgeWidth: number;       // 5..50 % of the picture size
    style: 'patches' | 'soft' | 'mirror';
    patchSize: number;       // 2..40 px: size of the grain patches
    evenLight: number;       // 0..100
    lightRadius: number;     // 5..50 % of the picture size: what counts as "large-scale" light
    colorMatch: number;      // 0..100
}

export const DEFAULT_LAYER_SEAMLESS: LayerSeamlessSettings = {
    edgeWidth: 22,
    style: 'patches',
    patchSize: 10,
    evenLight: 40,
    lightRadius: 25,
    colorMatch: 50,
};

function blurWrap(src: Float32Array, w: number, h: number, r: number): Float32Array {
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    if (r < 1) { out.set(src); return out; }
    const win = 2 * r + 1;
    for (let y = 0; y < h; y++) {
        let acc = 0;
        for (let x = -r; x <= r; x++) acc += src[y * w + ((x % w) + w) % w];
        for (let x = 0; x < w; x++) {
            tmp[y * w + x] = acc / win;
            acc += src[y * w + ((x + r + 1) % w)] - src[y * w + (((x - r) % w) + w) % w];
        }
    }
    for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[(((y % h) + h) % h) * w + x];
        for (let y = 0; y < h; y++) {
            out[y * w + x] = acc / win;
            acc += tmp[((y + r + 1) % h) * w + x] - tmp[(((y - r) % h + h) % h) * w + x];
        }
    }
    return out;
}

function hash(ix: number, iy: number): number {
    let h = (ix * 374761393 + iy * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = h ^ (h >>> 16);
    return ((h >>> 0) % 10000) / 10000;
}

function vnoise(x: number, y: number): number {
    const ix = Math.floor(x), iy = Math.floor(y);
    const tx = x - ix, ty = y - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Returns the seamless version of the picture as a new canvas (same size). */
export function makeLayerSeamless(img: CanvasImageSource & { width: number; height: number }, s: LayerSeamlessSettings): HTMLCanvasElement {
    const w = img.width, h = img.height;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const id = ctx.getImageData(0, 0, w, h);
    const d = id.data;
    const N = w * h;
    const ch = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    for (let p = 0; p < N; p++) { ch[0][p] = d[p * 4]; ch[1][p] = d[p * 4 + 1]; ch[2][p] = d[p * 4 + 2]; }

    // 1. Even out large-scale light and colour
    if (s.evenLight > 0) {
        const k = s.evenLight / 100;
        const r = Math.max(1, Math.round(Math.min(w, h) * s.lightRadius / 100));
        for (let i = 0; i < 3; i++) {
            const b1 = blurWrap(ch[i], w, h, r);
            const b = blurWrap(b1, w, h, Math.max(1, r >> 1));
            let mean = 0; for (let p = 0; p < N; p++) mean += b[p]; mean /= N;
            for (let p = 0; p < N; p++) ch[i][p] = ch[i][p] + k * (mean - b[p]);
        }
    }

    // 2. Edge fix with a copy moved by half the size (or mirrored)
    const band = Math.max(0.02, Math.min(0.5, s.edgeWidth / 100));
    const shifted = ch.map(src => {
        const out = new Float32Array(N);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            let sx: number, sy: number;
            if (s.style === 'mirror') {
                // folded copy: the same picture value at x = 0 and x = w - 1, so the repeat joins
                sx = Math.max(0, Math.min(w - 1, Math.round(Math.abs(x - (w - 1) / 2) + w / 4)));
                sy = Math.max(0, Math.min(h - 1, Math.round(Math.abs(y - (h - 1) / 2) + h / 4)));
            } else {
                sx = (x + (w >> 1)) % w;
                sy = (y + (h >> 1)) % h;
            }
            out[y * w + x] = src[sy * w + sx];
        }
        return out;
    });
    const lowR = Math.max(1, Math.round(s.patchSize * 0.8));
    const lowO = ch.map(a => blurWrap(a, w, h, lowR));
    const lowS = shifted.map(a => blurWrap(a, w, h, lowR));
    const ps = Math.max(2, s.patchSize);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const p = y * w + x;
            const dx = Math.min(x + 0.5, w - x - 0.5) / w, dy = Math.min(y + 0.5, h - y - 0.5) / h;
            const dEdge = Math.min(dx, dy);
            const wt = 1 - smooth(dEdge / band); // 1 at the border, 0 inside
            if (wt <= 0) continue;
            if (s.style === 'soft') {
                for (let i = 0; i < 3; i++) ch[i][p] = ch[i][p] * (1 - wt) + shifted[i][p] * wt;
                continue;
            }
            // big shapes blended smoothly, grain from one copy in irregular patches
            const n = vnoise(x / ps, y / ps) * 0.7 + vnoise(x / (ps * 0.45) + 31, y / (ps * 0.45) + 17) * 0.3;
            const pick = wt > n ? 1 : 0;
            for (let i = 0; i < 3; i++) {
                const low = lowO[i][p] * (1 - wt) + lowS[i][p] * wt;
                const grain = pick ? shifted[i][p] - lowS[i][p] : ch[i][p] - lowO[i][p];
                ch[i][p] = low + grain;
            }
        }
    }

    // 3. Edge colour match
    if (s.colorMatch > 0) {
        const k = s.colorMatch / 100;
        const bandPx = Math.max(2, Math.round(Math.min(w, h) * band * 0.5));
        for (let i = 0; i < 3; i++) {
            let mean = 0; for (let p = 0; p < N; p++) mean += ch[i][p]; mean /= N;
            const bandMean = (sel: (x: number, y: number) => boolean) => {
                let sum = 0, n = 0;
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sel(x, y)) { sum += ch[i][y * w + x]; n++; }
                return n ? sum / n : mean;
            };
            const left = bandMean(x => x < bandPx), right = bandMean(x => x >= w - bandPx);
            const top = bandMean((_x, y) => y < bandPx), bottom = bandMean((_x, y) => y >= h - bandPx);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                const p = y * w + x;
                const fl = 1 - smooth(x / (bandPx * 2)), fr = 1 - smooth((w - 1 - x) / (bandPx * 2));
                const ft = 1 - smooth(y / (bandPx * 2)), fb = 1 - smooth((h - 1 - y) / (bandPx * 2));
                ch[i][p] += k * (fl * (mean - left) + fr * (mean - right) + ft * (mean - top) + fb * (mean - bottom));
            }
        }
    }

    for (let p = 0; p < N; p++) {
        d[p * 4] = Math.max(0, Math.min(255, Math.round(ch[0][p])));
        d[p * 4 + 1] = Math.max(0, Math.min(255, Math.round(ch[1][p])));
        d[p * 4 + 2] = Math.max(0, Math.min(255, Math.round(ch[2][p])));
    }
    ctx.putImageData(id, 0, 0);
    return c;
}

/** Small 2 x 2 repeat of a picture, to see the seams. */
export function tiledPreview(src: CanvasImageSource & { width: number; height: number }, size = 180): string {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d')!;
    const half = size / 2;
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) ctx.drawImage(src, x * half, y * half, half, half);
    return c.toDataURL('image/png');
}
