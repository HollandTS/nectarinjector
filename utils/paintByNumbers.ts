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
    [/^rough\d/, 'rough'],
    [/^sandy\d/, 'sand'],
    [/^green\d/, 'green'],
    [/^pvclr\d/, 'pave'],
    [/^pave\d/, 'pave'],
    [/^blue\d/, 'blue'],
    [/^crys\d/, 'crystal'],
];

const LAT_PREFIX: Record<string, MaterialSlotId> = {
    clat: 'rough',
    dlat: 'sand',
    plat: 'pave',
    glat: 'green',
    blat: 'blue',
    cylat: 'crystal',
};

export type PaintPlan =
    | { kind: 'solid'; slot: MaterialSlotId }
    | { kind: 'lat'; slot: MaterialSlotId; base: MaterialSlotId; template: string };

/** What the number map of a vanilla file looks like, or null when it has none yet. */
export function paintPlanForFile(fileName: string): PaintPlan | null {
    const name = fileName.toLowerCase().replace(/\.[a-z0-9]+$/, '');
    const lat = /^(clat|dlat|plat|glat|blat|cylat)(\d{2})([a-z]?)$/.exec(name);
    if (lat) {
        return { kind: 'lat', slot: LAT_PREFIX[lat[1]], base: 'clear', template: `glat${lat[2]}${lat[3]}.tem` };
    }
    for (const [re, slot] of SOLID_PREFIX) if (re.test(name)) return { kind: 'solid', slot };
    return null;
}

export function slotsOfPlan(plan: PaintPlan): MaterialSlotId[] {
    return plan.kind === 'lat' ? [plan.slot, plan.base] : [plan.slot];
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
export async function renderPaintMaskSrc(fileName: string, parsed: TmpFile): Promise<{ src: string; slots: MaterialSlotId[] } | null> {
    const plan = paintPlanForFile(fileName);
    if (!plan) return null;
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
