/**
 * Theater catalogue (Phase 1): every tileset of the vanilla TS temperate theater, the files of
 * each tile (with their random copies a, b, c ...) and the cell layout of every file (height,
 * land type, ramp type). Taken from Theater Forge's ts_temperate.json, built there from the
 * theater INI and the vanilla files. The matching vanilla .tem files ship in
 * public/stock/ts_temperate/.
 */

export interface TheaterCell {
    slot: number;
    tx: number;
    ty: number;
    h: number;
    land: number;
    ramp: number;
}

export interface TheaterVariant {
    file: string;
    letter: string;
    cbx: number;
    cby: number;
    cx: number;
    cy: number;
    cells: TheaterCell[];
}

export interface TheaterTile {
    num: number;
    variants: TheaterVariant[];
    missing?: boolean;
}

export interface TheaterSet {
    index: number;
    name: string;
    prefix: string;
    tiles_in_set: number;
    module: string;
    morphable?: boolean;
    allow_to_place?: boolean;
    radar_low?: string;
    radar_high?: string;
    tiles: TheaterTile[];
}

export interface TheaterCatalog {
    theater: string;
    ext: string;
    general: Record<string, string>;
    sets: TheaterSet[];
}

export type TheaterModuleId =
    | 'palette' | 'ground' | 'water' | 'roads' | 'slopes' | 'cliffs'
    | 'tunnels' | 'misc' | 'finish' | 'objects' | 'export';

export interface TheaterModuleInfo {
    id: TheaterModuleId;
    label: string;
    description: string;
    /** Material slots this module paints with. */
    slots: MaterialSlotId[];
    /** True when the module has no tile sets yet (comes in a later phase). */
    later?: boolean;
}

export type MaterialSlotId =
    | 'clear' | 'rough' | 'sand' | 'pave' | 'green' | 'blue' | 'crystal' | 'damaged'
    | 'dirtroad' | 'pavedroad' | 'rockwall' | 'clifftop' | 'water' | 'shoresand' | 'swamp';

export interface MaterialSlotInfo {
    id: MaterialSlotId;
    label: string;
    hint: string;
}

export const MATERIAL_SLOTS: MaterialSlotInfo[] = [
    { id: 'clear', label: 'Clear', hint: 'Main ground (clear01, the base of most tiles)' },
    { id: 'rough', label: 'Rough', hint: 'Rough ground (ruff, rough, clat LATs)' },
    { id: 'sand', label: 'Sand', hint: 'Sand (sandy, slat LATs)' },
    { id: 'pave', label: 'Pavement', hint: 'Pavement (pave, pvclr, plat LATs)' },
    { id: 'green', label: 'Green', hint: 'Green grass (green, glat LATs)' },
    { id: 'blue', label: 'Blue Tiberium ground', hint: 'Blue ground (blue, blat LATs)' },
    { id: 'crystal', label: 'Crystal', hint: 'Crystal ground (crys, cylat LATs)' },
    { id: 'damaged', label: 'Damaged ground', hint: 'Damaged ground (dlat LATs)' },
    { id: 'dirtroad', label: 'Dirt road', hint: 'Dirt roads and their slopes' },
    { id: 'pavedroad', label: 'Paved road', hint: 'Paved roads, road ends, medians' },
    { id: 'rockwall', label: 'Rock wall', hint: 'Cliff walls, tunnels, waterfalls' },
    { id: 'clifftop', label: 'Cliff top', hint: 'Ground on top of cliffs' },
    { id: 'water', label: 'Water', hint: 'Water and waterfalls' },
    { id: 'shoresand', label: 'Shore sand', hint: 'Sand band of shores' },
    { id: 'swamp', label: 'Swamp', hint: 'Swamp ground' },
];

export const THEATER_MODULES: TheaterModuleInfo[] = [
    { id: 'palette', label: '1. Palette and look', description: 'Pick the palette and the light. (Palette Forge comes in a later phase.)', slots: [], later: true },
    { id: 'ground', label: '2. Ground + LATs', description: 'Clear, rough, sand, pavement, green and all their LAT transitions.', slots: ['clear', 'rough', 'sand', 'pave', 'green', 'blue', 'crystal', 'damaged'] },
    { id: 'water', label: '3. Water', description: 'Water, shores, swamp.', slots: ['water', 'shoresand', 'clear', 'swamp'] },
    { id: 'roads', label: '4. Roads', description: 'Dirt and paved roads, crossings, ends and road slopes.', slots: ['dirtroad', 'pavedroad', 'clear'] },
    { id: 'slopes', label: '5. Slopes', description: 'Slopes 1-20, ramp fix-ups and monorail slopes.', slots: ['clear', 'rough'] },
    { id: 'cliffs', label: '6. Cliffs', description: 'Cliffs, water cliffs, caves, destroyable cliffs.', slots: ['rockwall', 'clifftop', 'clear'] },
    { id: 'tunnels', label: '7. Tunnels + bridges', description: 'Tunnels and overpasses.', slots: ['rockwall', 'pavedroad'] },
    { id: 'misc', label: '8. One-off pieces', description: 'Crash site, scrin wreck, civilian pieces, tanker, ruin.', slots: [] },
    { id: 'finish', label: '9. Finish', description: 'Waterfalls, water slopes and the cliff ramp pieces. Made last, so rock and water match.', slots: ['rockwall', 'water'] },
    { id: 'objects', label: '10. Objects', description: 'Trees, smudges and rocks (SHP). Comes in a later phase.', slots: [], later: true },
    { id: 'export', label: '11. Check and export', description: 'Live map preview, validator, INI + MIX + palette zip. Comes in a later phase.', slots: [], later: true },
];

/** Sets made in the Finish step (they join cliffs, slopes and water). */
const LATE_SETS = new Set(['w-a-', 'w-b-', 'w-c-', 'w-d-', 'ramp', 'wslope']);

const baseUrl = (): string => ((import.meta as any).env?.BASE_URL || '/') as string;

let catalogPromise: Promise<TheaterCatalog> | null = null;

export function loadTheaterCatalog(): Promise<TheaterCatalog> {
    if (!catalogPromise) {
        catalogPromise = fetch(`${baseUrl()}data/ts_temperate.json`)
            .then(r => {
                if (!r.ok) throw new Error(`Catalogue not found (${r.status})`);
                return r.json();
            })
            .then((cat: TheaterCatalog) => {
                for (const s of cat.sets) {
                    if (LATE_SETS.has(s.prefix.toLowerCase())) s.module = 'finish';
                }
                return cat;
            })
            .catch(err => {
                catalogPromise = null;
                throw err;
            });
    }
    return catalogPromise;
}

export function setsForModule(cat: TheaterCatalog, module: TheaterModuleId): TheaterSet[] {
    return cat.sets.filter(s => s.module === module);
}

export function countSetFiles(set: TheaterSet, withCopies: boolean): number {
    return set.tiles.reduce((n, t) => n + (withCopies ? t.variants.length : Math.min(1, t.variants.length)), 0);
}

/** The files of a set: the main file of each tile, plus the a..g copies when asked. */
export function setFiles(set: TheaterSet, withCopies: boolean): TheaterVariant[] {
    const out: TheaterVariant[] = [];
    for (const t of set.tiles) {
        if (t.variants.length === 0) continue;
        if (withCopies) out.push(...t.variants);
        else out.push(t.variants.find(v => !v.letter) || t.variants[0]);
    }
    return out;
}

/** A short line about a set for the browser (cells, heights, ramps). */
export function describeSet(set: TheaterSet): string {
    const files = setFiles(set, true);
    const first = files[0];
    const ramps = new Set<number>();
    let maxH = 0;
    let multi = 0;
    for (const v of files) {
        if (v.cells.length > 1) multi++;
        for (const c of v.cells) {
            if (c.ramp) ramps.add(c.ramp);
            maxH = Math.max(maxH, c.h);
        }
    }
    const parts: string[] = [];
    parts.push(`${set.tiles.length} tile${set.tiles.length === 1 ? '' : 's'}`);
    if (files.length > set.tiles.length) parts.push(`${files.length} files with copies`);
    if (multi > 0) parts.push(`${multi} multi-cell`);
    if (maxH > 0) parts.push(`up to height ${maxH}`);
    if (ramps.size > 0) parts.push(`ramps ${[...ramps].sort((a, b) => a - b).join(',')}`);
    if (first) parts.push(`${first.cx}x${first.cy}`);
    return parts.join(' · ');
}

export function stockTileUrl(file: string): string {
    return `${baseUrl()}stock/ts_temperate/${file.toLowerCase()}`;
}
