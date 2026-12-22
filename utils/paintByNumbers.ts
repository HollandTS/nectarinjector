/**
 * Paint by numbers (Phase 2): every vanilla ground tile gets a hidden "number map" (its
 * injectionMaskSrc) where each material has its own key colour. The Theater panel then injects
 * each material's layer into its colour in one go, so a whole module is re-arted at once.
 *
 * - Solid ground tiles (clear, ruff, sandy, green, pvclr, blue, crys, rough, pave) are one
 *   material.
 * - LAT tiles (clat, dlat, plat, glat, blat, cylat) use the shape of Nectar's TS LAT templates
 *   (public/LATS/TS/glatNN.tem: index 96 = the LAT's own ground, 127 = clear), coloured with the
 *   set's material and the clear colour. All TS LAT sets share these 16 shapes.
 *
 * Green keeps the LAT key A colour and clear keeps key B, so the older A/B tools still work.
 */
import type { TmpFile } from './formats';
import type { PaletteColor } from './westwoodPaletteParser';
import { renderTmpToPng, parseTmpFile } from './westwoodTmpParser';
import { LAT_KEY_A, LAT_KEY_B, LAT_NEW_GROUND_INDEX, LAT_BASE_GROUND_INDEX } from './latMaskHelper';
import type { MaterialSlotId } from './theaterCatalog';

export interface Rgb { r: number; g: number; b: number; }

/** One fixed key colour per material slot (far apart, never in the TS palette's ground colours). */
export const SLOT_KEY_COLORS: Record<MaterialSlotId, Rgb> = {
    clear: { r: LAT_KEY_B.r, g: LAT_KEY_B.g, b: LAT_KEY_B.b },   // magenta
    green: { r: LAT_KEY_A.r, g: LAT_KEY_A.g, b: LAT_KEY_A.b },   // pure green
    rough: { r: 255, g: 128, b: 0 },
    sand: { r: 255, g: 255, b: 0 },
    pave: { r: 0, g: 0, b: 255 },
    blue: { r: 0, g: 255, b: 255 },
    crystal: { r: 128, g: 0, b: 255 },
    damaged: { r: 255, g: 0, b: 0 },
    dirtroad: { r: 128, g: 64, b: 0 },
    pavedroad: { r: 64, g: 64, b: 64 },
    rockwall: { r: 0, g: 128, b: 64 },
    clifftop: { r: 128, g: 255, b: 128 },
    water: { r: 0, g: 64, b: 192 },
    shoresand: { r: 255, g: 192, b: 128 },
    swamp: { r: 64, g: 128, b: 0 },
};

const SOLID_PREFIX: [RegExp, MaterialSlotId][] = [
    [/^clear\d/, 'clear'],
    [/^ruff\d/, 'rough'],
    [/^sandy\d/, 'sand'],
    [/^green\d/, 'green'],
    [/^pvclr\d/, 'pave'],
    [/^blue\d/, 'blue'],
    [/^crys\d/, 'crystal'],
    [/^water\d/, 'water'],
    [/^swamp\d/, 'swamp'],
    [/^slope\d/, 'clear'],
    [/^rmpfx\d/, 'clear'],
];

const LAT_PREFIX: Record<string, MaterialSlotId> = {
    clat: 'rough',
    dlat: 'sand',
    plat: 'pave',
    glat: 'green',
    blat: 'blue',
    cylat: 'crystal',
    slat: 'swamp',
};

/** Background slot of each LAT set (the part that is not the set's own ground). */
const LAT_BASE: Record<string, MaterialSlotId> = { slat: 'water' };

/** Colour classes Theater Forge measures in the stock pictures, and the slot each one paints with. */
export type PaintClass = 'clear' | 'water' | 'droad' | 'asphalt' | 'rock' | 'crys' | 'pvclr' | 'swamp' | 'beach';
export const CLASS_SLOT: Record<PaintClass, MaterialSlotId> = {
    clear: 'clear', water: 'water', droad: 'dirtroad', asphalt: 'pavedroad', rock: 'rockwall', crys: 'crystal', pvclr: 'pave', swamp: 'swamp', beach: 'shoresand',
};

/** Sets whose stock pictures are split into colour classes (from Theater Forge's stencil rules). */
const STENCIL_SETS: Record<string, PaintClass[]> = {
    shore: ['clear', 'beach', 'water'],
    wslope: ['clear', 'water'],
    'w-a-': ['clear', 'rock', 'water'], 'w-b-': ['clear', 'rock', 'water'], 'w-c-': ['clear', 'rock', 'water'], 'w-d-': ['clear', 'rock', 'water'],
    droads: ['clear', 'droad'], droadc: ['clear', 'droad'], droadj: ['clear', 'droad'], drslpe: ['clear', 'droad'],
    proad: ['clear', 'asphalt'], proadc: ['clear', 'asphalt'], p_end: ['clear', 'asphalt'], prslpe: ['clear', 'asphalt'],
    tslope: ['clear', 'asphalt'],
    ramp: ['clear', 'rock'],
    cliff: ['clear', 'rock'], dcliff: ['clear', 'rock'],
    ccliff: ['clear', 'crys', 'rock'],
    wcliff: ['clear', 'rock', 'water'], wcave: ['clear', 'rock', 'water'],
    pave: ['clear', 'pvclr'],
};

export type PaintPlan =
    | { kind: 'solid'; slot: MaterialSlotId }
    | { kind: 'lat'; slot: MaterialSlotId; base: MaterialSlotId; template: string }
    | { kind: 'stencil'; prefix: string; classes: PaintClass[] };

/** What the number map of a vanilla file looks like, or null when it has none yet. */
export function paintPlanForFile(fileName: string): PaintPlan | null {
    const name = fileName.toLowerCase().replace(/\.[a-z0-9]+$/, '');
    const lat = /^(clat|dlat|plat|glat|blat|cylat|slat)(\d{2})([a-z]?)$/.exec(name);
    if (lat) {
        return { kind: 'lat', slot: LAT_PREFIX[lat[1]], base: LAT_BASE[lat[1]] || 'clear', template: `glat${lat[2]}${lat[3]}.tem` };
    }
    for (const [re, slot] of SOLID_PREFIX) if (re.test(name)) return { kind: 'solid', slot };
    const pm = /^([a-z_\-]+?)\d/.exec(name);
    if (pm && STENCIL_SETS[pm[1]]) return { kind: 'stencil', prefix: pm[1], classes: STENCIL_SETS[pm[1]] };
    return null;
}

export function slotsOfPlan(plan: PaintPlan): MaterialSlotId[] {
    if (plan.kind === 'lat') return [plan.slot, plan.base];
    if (plan.kind === 'stencil') return plan.classes.map(c => CLASS_SLOT[c]);
    return [plan.slot];
}

function flatPalette(c: Rgb): PaletteColor[] {
    const out: PaletteColor[] = [];
    for (let i = 0; i < 256; i++) out.push({ r: c.r, g: c.g, b: c.b });
    return out;
}

const templateCache = new Map<string, Promise<TmpFile | null>>();

function loadLatTemplate(file: string): Promise<TmpFile | null> {
    let p = templateCache.get(file);
    if (!p) {
        const base = (import.meta as any).env?.BASE_URL ?? '/';
        p = fetch(`${base}LATS/TS/${file}`)
            .then(r => (r.ok ? r.arrayBuffer() : null))
            .then(buf => (buf ? parseTmpFile(buf) : null))
            .catch(() => null);
        templateCache.set(file, p);
    }
    return p;
}

/**
 * Renders the number map of a vanilla tile with the same size and offsets as the tile itself.
 * For LATs the vanilla tile's geometry is kept and only the diamond pixels come from the template.
 */
export async function renderPaintMaskSrc(
    fileName: string,
    parsed: TmpFile,
    palette?: PaletteColor[],
    fetchStock?: (file: string) => Promise<ArrayBuffer>
): Promise<{ src: string; slots: MaterialSlotId[] } | null> {
    const plan = paintPlanForFile(fileName);
    if (!plan) return null;
    if (plan.kind === 'stencil') {
        if (!palette || !fetchStock) return null;
        const classPal = await classPaletteFor(plan.prefix, plan.classes, palette, fetchStock);
        if (!classPal) return null;
        return { src: renderTmpToPng(parsed, classPal).src, slots: slotsOfPlan(plan) };
    }
    if (plan.kind === 'solid') {
        return { src: renderTmpToPng(parsed, flatPalette(SLOT_KEY_COLORS[plan.slot])).src, slots: [plan.slot] };
    }
    const tpl = await loadLatTemplate(plan.template);
    if (!tpl) return null;
    const tiles = (parsed.tiles || []).map((t: any, i: number) => {
        const tt: any = (tpl.tiles || [])[i];
        if (!t || !t.data || !tt || !tt.data || tt.data.length !== t.data.length) return t;
        return { ...t, data: tt.data };
    });
    const pal = flatPalette(SLOT_KEY_COLORS[plan.base]);
    const a = SLOT_KEY_COLORS[plan.slot];
    pal[LAT_NEW_GROUND_INDEX] = { r: a.r, g: a.g, b: a.b };
    const b = SLOT_KEY_COLORS[plan.base];
    pal[LAT_BASE_GROUND_INDEX] = { r: b.r, g: b.g, b: b.b };
    return { src: renderTmpToPng({ ...(parsed as any), tiles } as TmpFile, pal).src, slots: slotsOfPlan(plan) };
}

export function rgbCss(c: Rgb): string {
    return `rgb(${c.r}, ${c.g}, ${c.b})`;
}

// ---------------------------------------------------------------- colour classes (Theater Forge's stencils)
/** Stock files that show each class (Theater Forge's CLASS_REFS). Rock lives in the cliff faces (extra images). */
const CLASS_REFS: Record<PaintClass, { files: string[]; extra: boolean }> = {
    clear: { files: ['clear01', 'clear01a', 'clear01b', 'clear01c', 'clear01d', 'clear01e', 'clear01f', 'clear01g'], extra: false },
    water: { files: ['water01', 'water02', 'water03', 'water04', 'water05', 'water06', 'water07', 'water08'], extra: false },
    droad: { files: ['droads01', 'droads02', 'droads03', 'droads04', 'droads05', 'droads06', 'droads07', 'droads08'], extra: false },
    asphalt: { files: ['proad01', 'proad01a', 'proad01b', 'proad02', 'proad03', 'proad04', 'proad05', 'proad06'], extra: false },
    rock: { files: ['cliff01', 'cliff02', 'cliff03', 'cliff04', 'cliff05', 'cliff06', 'cliff07', 'cliff08', 'cliff09', 'cliff10'], extra: true },
    crys: { files: ['crys01', 'crys01a', 'crys01b', 'crys01c', 'crys01d', 'crys01e', 'crys01f', 'crys01g'], extra: false },
    pvclr: { files: ['pvclr01', 'pvclr01a', 'pvclr01b', 'pvclr01c', 'pvclr01d', 'pvclr01e', 'pvclr01f', 'pvclr01g'], extra: false },
    beach: { files: ['sandy01', 'sandy01a', 'sandy01b', 'sandy01c', 'sandy01d', 'sandy01e', 'sandy01f', 'sandy01g'], extra: false },
    swamp: { files: ['swamp01', 'swamp01a', 'swamp01b', 'swamp01c', 'swamp02', 'swamp03', 'swamp04', 'swamp05'], extra: false },
};

const KEEP_COLOR = { r: 1, g: 2, b: 3 }; // matches no key colour: those pixels keep their stock look

const refIndexCache = new Map<PaintClass, Promise<Uint32Array>>();

/** How often each palette index appears in the class's reference pictures. */
function classIndexCounts(cls: PaintClass, fetchStock: (file: string) => Promise<ArrayBuffer>): Promise<Uint32Array> {
    let p = refIndexCache.get(cls);
    if (!p) {
        p = (async () => {
            const counts = new Uint32Array(256);
            const ref = CLASS_REFS[cls];
            for (const f of ref.files) {
                try {
                    const t: any = parseTmpFile(await fetchStock(`${f}.tem`));
                    for (const tile of t.tiles || []) {
                        if (!tile) continue;
                        const arr = ref.extra ? tile.extraImageData : tile.data;
                        if (!arr) continue;
                        for (let i = 0; i < arr.length; i++) if (arr[i]) counts[arr[i]]++;
                    }
                } catch { /* missing reference file: skip */ }
            }
            return counts;
        })();
        refIndexCache.set(cls, p);
    }
    return p;
}

interface Gauss { mu: number[]; icov: number[][]; logdet: number; }

function gaussOf(counts: Uint32Array, pal: PaletteColor[]): Gauss {
    let n = 0;
    const mu = [0, 0, 0];
    for (let i = 1; i < 256; i++) {
        const c = counts[i]; if (!c) continue;
        const col = pal[i] || { r: 0, g: 0, b: 0 };
        mu[0] += col.r * c; mu[1] += col.g * c; mu[2] += col.b * c; n += c;
    }
    if (n === 0) return { mu: [128, 128, 128], icov: [[1 / 400, 0, 0], [0, 1 / 400, 0], [0, 0, 1 / 400]], logdet: Math.log(400 ** 3) };
    mu[0] /= n; mu[1] /= n; mu[2] /= n;
    const cov = [[25, 0, 0], [0, 25, 0], [0, 0, 25]];
    for (let i = 1; i < 256; i++) {
        const c = counts[i]; if (!c) continue;
        const col = pal[i] || { r: 0, g: 0, b: 0 };
        const d = [col.r - mu[0], col.g - mu[1], col.b - mu[2]];
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a][b] += (d[a] * d[b] * c) / n;
    }
    const [[a, b, c], [d, e, f], [g, h, k]] = cov;
    const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
    const inv = [
        [(e * k - f * h) / det, (c * h - b * k) / det, (b * f - c * e) / det],
        [(f * g - d * k) / det, (a * k - c * g) / det, (c * d - a * f) / det],
        [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det],
    ];
    return { mu, icov: inv, logdet: Math.log(Math.max(det, 1e-9)) };
}

function mahal(g: Gauss, r: number, gr: number, b: number): number {
    const d = [r - g.mu[0], gr - g.mu[1], b - g.mu[2]];
    let s = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += d[i] * g.icov[i][j] * d[j];
    return s;
}

const classPalCache = new Map<string, Promise<PaletteColor[] | null>>();
const palSerial = new WeakMap<PaletteColor[], number>();
let palCounter = 0;

/**
 * Palette that turns every stock colour into the key colour of its class (nearest Gaussian, as in
 * Theater Forge). Road paint, foam and grey concrete keep their stock colours.
 */
export function classPaletteFor(prefix: string, classes: PaintClass[], pal: PaletteColor[], fetchStock: (file: string) => Promise<ArrayBuffer>): Promise<PaletteColor[] | null> {
    let id = palSerial.get(pal);
    if (id === undefined) { id = ++palCounter; palSerial.set(pal, id); }
    const key = `${id}|${prefix}|${classes.join(',')}`;
    let p = classPalCache.get(key);
    if (!p) {
        p = (async () => {
            const gs = await Promise.all(classes.map(async c => gaussOf(await classIndexCounts(c, fetchStock), pal)));
            const out: PaletteColor[] = [];
            const foam = /^w-[a-d]-$/.test(prefix);
            for (let i = 0; i < 256; i++) {
                const col = pal[i] || { r: 0, g: 0, b: 0 };
                let best = 0, bestV = Infinity;
                gs.forEach((g, k) => { const v = mahal(g, col.r, col.g, col.b) + g.logdet; if (v < bestV) { bestV = v; best = k; } });
                let cls: PaintClass | null = classes[best];
                const mx = Math.max(col.r, col.g, col.b), mn = Math.min(col.r, col.g, col.b);
                const lum = col.r * 0.299 + col.g * 0.587 + col.b * 0.114;
                const sat = (mx - mn) / Math.max(mx, 1);
                if (cls === 'asphalt' && (lum >= 92 || sat >= 0.45)) cls = null;        // road paint and kerbs
                if (cls === 'water' && sat < 0.16) cls = null;                         // grey concrete
                if (foam && lum >= 118 && col.b >= col.r - 4 && mx - mn < 52) cls = null; // falling water foam
                const c = cls ? SLOT_KEY_COLORS[CLASS_SLOT[cls]] : KEEP_COLOR;
                out.push({ r: c.r, g: c.g, b: c.b });
            }
            return out;
        })().catch(() => null);
        classPalCache.set(key, p);
    }
    return p;
}
