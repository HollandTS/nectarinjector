/**
 * Shores and water look (Theater Forge style, with extras): every shore tile keeps the game's own
 * shore line (from its number map), and on top of that line we draw a beach band, wet sand, foam,
 * surf lines, shallow water colour, a 3D lit bank and sun glints. All of it is measured from the
 * shore line itself, so it follows the coast the way the game's tiles do.
 */

export interface ShoreStyle {
    beachWidth: number;   // px, 0 = no beach band (needs the Shore sand material)
    beachWobble: number;  // 0..1
    wetSand: number;      // 0..1
    wetWidth: number;     // px
    foam: number;         // 0..1
    foamWidth: number;    // px
    foamBreakup: number;  // 0..1, how broken the foam line is
    foamColor: string;    // #rrggbb
    surfLines: number;    // 0..3 extra wave lines out on the water
    surfSpacing: number;  // px between lines
    surfStrength: number; // 0..1
    shallow: number;      // 0..1 shallow water colour near the coast
    shallowWidth: number; // px
    shallowColor: string; // #rrggbb
    bank: number;         // 0..1 3D bank height (light and shadow on the coast)
    bankWidth: number;    // px, how wide the slope of the bank is
    lightAngle: number;   // degrees, where the light comes from (315 = top left, like the game)
    sparkle: number;      // 0..1 sun glints on the water
}

export const DEFAULT_SHORE_STYLE: ShoreStyle = {
    beachWidth: 6, beachWobble: 0.6,
    wetSand: 0.5, wetWidth: 6,
    foam: 0.5, foamWidth: 5, foamBreakup: 0.45, foamColor: '#eef4f8',
    surfLines: 1, surfSpacing: 6, surfStrength: 0.35,
    shallow: 0.35, shallowWidth: 10, shallowColor: '#3f8f8a',
    bank: 0.45, bankWidth: 6, lightAngle: 315,
    sparkle: 0.15,
};

export const SHORE_PRESETS: { id: string; label: string; style: Partial<ShoreStyle> }[] = [
    { id: 'ts', label: 'Tiberian Sun', style: {} },
    {
        id: 'tropical', label: 'Tropical beach', style: {
            beachWidth: 11, beachWobble: 0.7, wetSand: 0.45, wetWidth: 5, foam: 0.75, foamWidth: 4, foamBreakup: 0.35,
            foamColor: '#ffffff', surfLines: 2, surfSpacing: 6, surfStrength: 0.45,
            shallow: 0.7, shallowWidth: 16, shallowColor: '#38c3b8', bank: 0.3, bankWidth: 8, sparkle: 0.35,
        },
    },
    {
        id: 'muddy', label: 'Muddy river', style: {
            beachWidth: 0, wetSand: 0.85, wetWidth: 9, foam: 0.2, foamWidth: 3, foamBreakup: 0.7, foamColor: '#c9c2a8',
            surfLines: 0, shallow: 0.6, shallowWidth: 12, shallowColor: '#6b5a3a', bank: 0.55, bankWidth: 5, sparkle: 0.05,
        },
    },
    {
        id: 'rocky', label: 'Rocky coast', style: {
            beachWidth: 2, beachWobble: 0.9, wetSand: 0.65, wetWidth: 4, foam: 0.9, foamWidth: 6, foamBreakup: 0.55,
            foamColor: '#f4f8fb', surfLines: 3, surfSpacing: 5, surfStrength: 0.55,
            shallow: 0.25, shallowWidth: 7, shallowColor: '#2f6f78', bank: 0.85, bankWidth: 4, sparkle: 0.2,
        },
    },
    {
        id: 'lake', label: 'Calm lake', style: {
            beachWidth: 4, beachWobble: 0.5, wetSand: 0.4, wetWidth: 5, foam: 0.15, foamWidth: 3, foamBreakup: 0.6,
            surfLines: 0, shallow: 0.5, shallowWidth: 12, shallowColor: '#4c8a6a', bank: 0.35, bankWidth: 7, sparkle: 0.4,
        },
    },
];

export function presetStyle(id: string): ShoreStyle {
    const p = SHORE_PRESETS.find(x => x.id === id);
    return { ...DEFAULT_SHORE_STYLE, ...(p?.style || {}) };
}

const STORE_KEY = 'nectar.shoreStyle.v1';
export function loadShoreStyle(): ShoreStyle {
    try {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) return { ...DEFAULT_SHORE_STYLE, ...JSON.parse(raw) };
    } catch { /* ignore */ }
    return { ...DEFAULT_SHORE_STYLE };
}
export function saveShoreStyle(s: ShoreStyle): void {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export function hexToRgb(hex: string): [number, number, number] {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return [238, 244, 248];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/** Bank height at a world pixel: land rises from the water line, the water goes a little down. */
export function bankHeight(isWater: boolean, dWater: number, dLand: number, s: ShoreStyle): number {
    if (s.bank <= 0) return 0;
    const bw = Math.max(1, s.bankWidth);
    if (isWater) return -0.5 * smooth(0, bw * 1.5, dLand);
    return smooth(0, bw, dWater);
}

export interface ShoreSample {
    isWater: boolean;
    dWater: number;  // distance to the nearest water pixel (0 on water)
    dLand: number;   // distance to the nearest land pixel (0 on land)
    gx: number;      // bank height slope, x (per pixel)
    gy: number;      // bank height slope, y
    n1: number;      // smooth noise -1..1 (big)
    n2: number;      // smooth noise -1..1 (small)
    rnd: number;     // 0..1 per pixel random
}

/** Changes one pixel's colour for the shore look. rgb is changed in place. */
export function shadeShorePixel(rgb: [number, number, number], q: ShoreSample, s: ShoreStyle,
    foamRgb: [number, number, number], shallowRgb: [number, number, number]): void {
    let [r, g, b] = rgb;
    const lum = (rr: number, gg: number, bb: number) => rr * 0.299 + gg * 0.587 + bb * 0.114;
    if (q.isWater) {
        // shallow water colour, strongest at the coast
        if (s.shallow > 0 && q.dLand < s.shallowWidth) {
            const t = Math.pow(1 - q.dLand / Math.max(1, s.shallowWidth), 1.4) * s.shallow * (0.85 + 0.15 * q.n1);
            const f = lum(r, g, b) / Math.max(30, lum(shallowRgb[0], shallowRgb[1], shallowRgb[2]));
            const tr = Math.min(255, shallowRgb[0] * f * 1.1), tg = Math.min(255, shallowRgb[1] * f * 1.1), tb = Math.min(255, shallowRgb[2] * f * 1.1);
            r += (tr - r) * t; g += (tg - g) * t; b += (tb - b) * t;
        }
    } else if (s.wetSand > 0 && q.dWater < s.wetWidth) {
        // wet sand / mud: darker and a bit cooler right at the water
        const t = Math.pow(1 - q.dWater / Math.max(1, s.wetWidth), 1.2) * s.wetSand * 0.5 * (0.85 + 0.15 * q.n2);
        r *= 1 - t; g *= 1 - t * 0.92; b *= 1 - t * 0.78;
    }
    // 3D bank: light and shadow from the bank's slope
    if (s.bank > 0 && (q.gx !== 0 || q.gy !== 0)) {
        const a = (s.lightAngle * Math.PI) / 180;
        const lx = Math.cos(a), ly = Math.sin(a);   // screen: x right, y down; 315 deg = up left
        const k = s.bank * 2.6;
        const slope = -(q.gx * lx + q.gy * ly);      // >0 = faces the light
        const f = Math.max(0.68, Math.min(1.35, 1 + k * slope));
        r *= f; g *= f; b *= f;
    }
    if (q.isWater) {
        // foam at the coast, broken up by noise
        if (s.foam > 0 && q.dLand < s.foamWidth) {
            const edge = 1 - q.dLand / Math.max(1, s.foamWidth);
            const brk = 1 - s.foamBreakup * (0.5 - 0.5 * (q.n2 * 0.7 + q.n1 * 0.3)) * 1.6;
            const t = Math.max(0, Math.min(1, Math.pow(edge, 1.3) * Math.max(0, brk) * s.foam * 1.35));
            r += (foamRgb[0] - r) * t; g += (foamRgb[1] - g) * t; b += (foamRgb[2] - b) * t;
        }
        // surf lines further out, following the coast
        if (s.surfLines > 0 && s.surfStrength > 0) {
            for (let k = 1; k <= s.surfLines; k++) {
                const d0 = s.foamWidth + s.surfSpacing * k + q.n1 * s.surfSpacing * 0.35;
                const dd = Math.abs(q.dLand - d0);
                if (dd > 1.6) continue;
                const brk = 0.5 + 0.5 * q.n2;
                if (brk < 0.35) continue;
                const t = (1 - dd / 1.6) * (brk - 0.35) / 0.65 * s.surfStrength * (1 - (k - 1) * 0.25) * 0.8;
                r += (foamRgb[0] - r) * t; g += (foamRgb[1] - g) * t; b += (foamRgb[2] - b) * t;
            }
        }
    }
    rgb[0] = r; rgb[1] = g; rgb[2] = b;
}

/** Sun glints: tiny bright specks on water (point-like, so they never make a seam). */
export function sparklePixel(rgb: [number, number, number], s: ShoreStyle, rnd: number, n1: number): void {
    if (s.sparkle <= 0) return;
    const thr = 1 - s.sparkle * 0.012 * (0.6 + 0.4 * (n1 * 0.5 + 0.5));
    if (rnd < thr) return;
    const t = 0.55 + 0.45 * (rnd - thr) / Math.max(1e-6, 1 - thr);
    rgb[0] += (255 - rgb[0]) * t; rgb[1] += (255 - rgb[1]) * t; rgb[2] += (250 - rgb[2]) * t;
}
