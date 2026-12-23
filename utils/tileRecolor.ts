/**
 * Recolor tiles: colour and filter changes for selected tiles (like a layer's Colors & Filters),
 * a colour match that takes the colours of a layer or of other tiles, and a palette preview.
 */
import type { OverlayFilters } from '../types';
import { applyAdvancedEffects } from './filterEngine';
import { applyPaletteLimitToCanvas } from './paletteViewerHelper';
import type { PaletteColor } from './westwoodPaletteParser';

export interface RecolorSettings {
    brightness: number;   // 100 = same
    contrast: number;     // 100 = same
    saturation: number;   // 100 = same
    hue: number;          // degrees
    temperature: number;  // -100 cool .. 100 warm
    tintColor: string;    // #rrggbb
    tint: number;         // 0..100
    sharpSmooth: number;  // -100 smooth .. 100 sharp
    match: number;        // 0..100 how much of the picked colours
    matchSpread: number;  // 0..100 how much of the picked colours' contrast (spread) is taken too
}

export const DEFAULT_RECOLOR: RecolorSettings = {
    brightness: 100, contrast: 100, saturation: 100, hue: 0, temperature: 0,
    tintColor: '#c8a060', tint: 0, sharpSmooth: 0, match: 100, matchSpread: 70,
};

export function isNeutral(s: RecolorSettings, hasSource: boolean): boolean {
    return s.brightness === 100 && s.contrast === 100 && s.saturation === 100 && s.hue === 0 && s.temperature === 0
        && s.tint === 0 && s.sharpSmooth === 0 && (!hasSource || s.match === 0);
}

// ---------------------------------------------------------------- Lab
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const unlin = (c: number) => { const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.max(0, Math.min(255, v * 255)); };
const fLab = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fInv = (t: number) => { const t3 = t * t * t; return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787; };
const LIN = new Float32Array(256).map((_, i) => lin(i));

function rgbToLab(r: number, g: number, b: number, out: number[]): void {
    const R = LIN[r | 0], G = LIN[g | 0], B = LIN[b | 0];
    const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
    const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
    const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    const fx = fLab(x), fy = fLab(y), fz = fLab(z);
    out[0] = 116 * fy - 16; out[1] = 500 * (fx - fy); out[2] = 200 * (fy - fz);
}
function labToRgb(L: number, A: number, Bv: number, out: number[]): void {
    const fy = (L + 16) / 116, fx = fy + A / 500, fz = fy - Bv / 200;
    const x = fInv(fx) * 0.95047, y = fInv(fy), z = fInv(fz) * 1.08883;
    const R = x * 3.2406 + y * -1.5372 + z * -0.4986;
    const G = x * -0.9689 + y * 1.8758 + z * 0.0415;
    const B = x * 0.0557 + y * -0.2040 + z * 1.0570;
    out[0] = unlin(R); out[1] = unlin(G); out[2] = unlin(B);
}

export interface ColorStats { mean: [number, number, number]; std: [number, number, number]; count: number }

/** Average colour and spread (in Lab) of the visible pixels of some pictures. */
export async function colorStatsOf(srcs: string[], maxPixels = 200000): Promise<ColorStats | null> {
    const sum = [0, 0, 0], sq = [0, 0, 0];
    let n = 0;
    const lab = [0, 0, 0];
    for (const src of srcs) {
        const img = await loadImg(src);
        if (!img) continue;
        const c = document.createElement('canvas');
        const scale = Math.min(1, Math.sqrt(maxPixels / Math.max(1, srcs.length) / Math.max(1, img.width * img.height)));
        c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 128) continue;
            rgbToLab(d[i], d[i + 1], d[i + 2], lab);
            for (let k = 0; k < 3; k++) { sum[k] += lab[k]; sq[k] += lab[k] * lab[k]; }
            n++;
        }
    }
    if (n === 0) return null;
    const mean = sum.map(v => v / n) as [number, number, number];
    const std = sq.map((v, k) => Math.sqrt(Math.max(1e-6, v / n - mean[k] * mean[k]))) as [number, number, number];
    return { mean, std, count: n };
}

export function loadImg(src: string): Promise<HTMLImageElement | null> {
    return new Promise(res => {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = src;
    });
}

function hexRgb(hex: string): [number, number, number] {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    const n = m ? parseInt(m[1], 16) : 0xc8a060;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Changes a canvas in place. source/target: colour stats for the colour match (target = the whole
 * group of tiles being changed, so they all move the same way).
 */
export function recolorCanvas(canvas: HTMLCanvasElement, s: RecolorSettings, source: ColorStats | null, target: ColorStats | null, palette?: PaletteColor[] | null): void {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const W = canvas.width, H = canvas.height;
    if (!W || !H) return;
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const doMatch = !!source && !!target && s.match > 0;
    const mAmt = s.match / 100, spread = s.matchSpread / 100;
    const br = s.brightness / 100, ct = s.contrast / 100, sat = s.saturation / 100;
    const a = (s.hue * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
    const hm = [
        0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
        0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283,
        0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072,
    ];
    const temp = s.temperature / 100;
    const [tr, tg, tb] = hexRgb(s.tintColor);
    const tLum = Math.max(20, tr * 0.299 + tg * 0.587 + tb * 0.114);
    const tint = s.tint / 100;
    const lab = [0, 0, 0], rgb = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        let r = d[i], g = d[i + 1], b = d[i + 2];
        if (doMatch) {
            rgbToLab(r, g, b, lab);
            for (let k = 0; k < 3; k++) {
                const ratio = 1 + (source!.std[k] / Math.max(0.5, target!.std[k]) - 1) * spread;
                const v = (lab[k] - target!.mean[k]) * ratio + source!.mean[k];
                lab[k] += (v - lab[k]) * mAmt;
            }
            labToRgb(lab[0], lab[1], lab[2], rgb);
            r = rgb[0]; g = rgb[1]; b = rgb[2];
        }
        if (s.hue !== 0) {
            const nr = hm[0] * r + hm[1] * g + hm[2] * b, ng = hm[3] * r + hm[4] * g + hm[5] * b, nb = hm[6] * r + hm[7] * g + hm[8] * b;
            r = nr; g = ng; b = nb;
        }
        if (sat !== 1) {
            const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
        }
        if (br !== 1) { r *= br; g *= br; b *= br; }
        if (ct !== 1) { r = (r - 128) * ct + 128; g = (g - 128) * ct + 128; b = (b - 128) * ct + 128; }
        if (temp !== 0) { r *= 1 + temp * 0.12; g *= 1 + temp * 0.02; b *= 1 - temp * 0.12; }
        if (tint > 0) {
            const l = Math.max(0, 0.299 * r + 0.587 * g + 0.114 * b) / tLum;
            r += (tr * l - r) * tint; g += (tg * l - g) * tint; b += (tb * l - b) * tint;
        }
        d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
        d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
        d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    ctx.putImageData(img, 0, 0);
    if (s.sharpSmooth !== 0) {
        const alpha = ctx.getImageData(0, 0, W, H).data.filter((_, i) => i % 4 === 3);
        applyAdvancedEffects(ctx, W, H, { masterSharpSmooth: s.sharpSmooth, renderMode: 'pixel' } as unknown as OverlayFilters);
        const after = ctx.getImageData(0, 0, W, H);
        for (let i = 0, j = 3; j < after.data.length; i++, j += 4) after.data[j] = alpha[i];
        ctx.putImageData(after, 0, 0);
    }
    if (palette && palette.length > 0) applyPaletteLimitToCanvas(canvas, palette);
}

/** Recolors one picture and returns the new one as a PNG data URL. */
export async function recolorSrc(src: string, s: RecolorSettings, source: ColorStats | null, target: ColorStats | null, palette?: PaletteColor[] | null): Promise<string | null> {
    const img = await loadImg(src);
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0);
    recolorCanvas(c, s, source, target, palette);
    return c.toDataURL('image/png');
}
