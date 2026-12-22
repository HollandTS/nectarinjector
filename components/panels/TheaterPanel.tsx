import React from 'react';
import DraggableContainer from '../DraggableContainer';
import { X, ChevronDown, ChevronRight, Layers, Palette } from 'lucide-react';
import type { ProjectOverlay } from '../../types';
import type { PaletteColor } from '../../utils/westwoodPaletteParser';
import { loadDefaultPalette } from '../../utils/westwoodPaletteParser';
import {
    THEATER_MODULES, MATERIAL_SLOTS, loadTheaterCatalog, setsForModule, setFiles, describeSet,
    TheaterCatalog, TheaterSet, TheaterVariant, MaterialSlotId, TheaterModuleId,
} from '../../utils/theaterCatalog';
import { stockTileThumb } from '../../utils/stockTiles';
import { SLOT_KEY_COLORS, rgbCss } from '../../utils/paintByNumbers';

export type TheaterMaterials = Partial<Record<MaterialSlotId, string | null>>;

interface TheaterPanelProps {
    isOpen: boolean;
    onClose: () => void;
    palette: PaletteColor[] | null;
    overlays: ProjectOverlay[];
    materials: TheaterMaterials;
    onChangeMaterials: (next: TheaterMaterials) => void;
    onPaintByNumbers?: (opts?: { softness?: number; roughness?: number; cliffShading?: number }) => Promise<void>;
    paintTileCount?: number;
    /** Loads the given vanilla files as held tiles (click the canvas to drop them). */
    onPlaceFiles: (variants: TheaterVariant[], label: string, moduleId?: string) => Promise<void>;
    onOpenLats?: () => void;
}

const LAT_PREFIXES = new Set(['clat', 'slat', 'plat', 'glat', 'blat', 'dlat', 'cylat']);

const StockThumb: React.FC<{ file: string; palette: PaletteColor[] | null }> = ({ file, palette }) => {
    const [src, setSrc] = React.useState<string | null>(null);
    const [failed, setFailed] = React.useState(false);
    React.useEffect(() => {
        let cancelled = false;
        if (!palette) return;
        stockTileThumb(file, palette)
            .then(s => { if (!cancelled) setSrc(s); })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, [file, palette]);
    return (
        <div className="flex flex-col items-center gap-0.5 w-[72px]" title={file}>
            <div className="w-[72px] h-[48px] flex items-center justify-center bg-black/30 rounded border border-white/5 overflow-hidden">
                {src ? (
                    <img src={src} alt={file} className="max-w-full max-h-full image-pixelated" style={{ imageRendering: 'pixelated' }} />
                ) : (
                    <span className="text-[8px] text-white/30">{failed ? 'missing' : '...'}</span>
                )}
            </div>
            <span className="text-[8px] text-white/40 truncate w-full text-center">{file.replace(/\.tem$/i, '')}</span>
        </div>
    );
};

export const TheaterPanel: React.FC<TheaterPanelProps> = ({
    isOpen, onClose, palette, overlays, materials, onChangeMaterials, onPlaceFiles, onOpenLats, onPaintByNumbers, paintTileCount = 0,
}) => {
    const [catalog, setCatalog] = React.useState<TheaterCatalog | null>(null);
    const [loadError, setLoadError] = React.useState<string | null>(null);
    const [tab, setTab] = React.useState<'modules' | 'materials'>('modules');
    const [openModule, setOpenModule] = React.useState<TheaterModuleId | null>('ground');
    const [openSet, setOpenSet] = React.useState<string | null>(null);
    const [withCopies, setWithCopies] = React.useState(true);
    const [softness, setSoftness] = React.useState(4);
    const [roughness, setRoughness] = React.useState(40);
    const [cliffShading, setCliffShading] = React.useState(70);
    const [busy, setBusy] = React.useState<string | null>(null);
    const [thumbPalette, setThumbPalette] = React.useState<PaletteColor[] | null>(palette);
    const [panelSize, setPanelSize] = React.useState({ width: 520, height: 640 });

    React.useEffect(() => {
        if (!isOpen || catalog) return;
        loadTheaterCatalog().then(setCatalog).catch(e => setLoadError(String(e?.message || e)));
    }, [isOpen, catalog]);

    React.useEffect(() => {
        if (palette && palette.length > 0) { setThumbPalette(palette); return; }
        loadDefaultPalette().then(setThumbPalette).catch(() => setThumbPalette(null));
    }, [palette]);

    const layerOptions = overlays.filter(o => !o.id.startsWith('3d-obj:') && !o.id.startsWith('all-layers:') && !o.id.startsWith('scene-group'));

    const place = async (variants: TheaterVariant[], label: string, moduleId?: string) => {
        if (variants.length === 0) return;
        setBusy(label);
        try { await onPlaceFiles(variants, label, moduleId); } finally { setBusy(null); }
    };

    if (!isOpen) return null;

    const moduleSets = (id: TheaterModuleId): TheaterSet[] => (catalog ? setsForModule(catalog, id) : []);

    return (
        <DraggableContainer
            initialPos={{ x: 140, y: 90 }}
            resizable={true}
            size={panelSize}
            onResize={setPanelSize}
            minWidth={420}
            minHeight={360}
            className="bg-[#0d1117]/95 border border-white/10 rounded-2xl shadow-2xl backdrop-blur-xl flex flex-col z-[1000] max-h-[92vh] overflow-hidden"
        >
            <div className="p-3 border-b border-white/5 flex justify-between items-center drag-handle cursor-move bg-white/5">
                <div className="flex flex-col">
                    <span className="text-[8px] font-black uppercase tracking-widest text-white/40">Theater</span>
                    <span className="text-xs font-bold text-white">TS temperate · 48x24</span>
                </div>
                <button onClick={onClose} className="p-1 hover:bg-white/10 rounded-lg" title="Close"><X size={16} className="text-white/60" /></button>
            </div>

            <div className="flex border-b border-white/5">
                <button onClick={() => setTab('modules')} className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1 ${tab === 'modules' ? 'text-sky-300 border-b-2 border-sky-400 bg-white/5' : 'text-white/40 hover:text-white/70'}`}>
                    <Layers size={12} /> Modules and sets
                </button>
                <button onClick={() => setTab('materials')} className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1 ${tab === 'materials' ? 'text-sky-300 border-b-2 border-sky-400 bg-white/5' : 'text-white/40 hover:text-white/70'}`}>
                    <Palette size={12} /> Materials
                </button>
            </div>

            <div className="flex-grow overflow-y-auto p-3 space-y-2">
                {loadError && <div className="text-xs text-red-300">Could not load the tile list: {loadError}</div>}
                {!catalog && !loadError && <div className="text-xs text-white/50">Loading the tile list...</div>}
                {busy && <div className="text-[10px] text-sky-300">Loading {busy}... then click on the canvas to drop the tiles.</div>}

                {catalog && tab === 'modules' && (
                    <>
                        <p className="text-[10px] text-white/50 leading-snug">
                            Every tile set of the vanilla TS temperate theater, grouped like Theater Forge.
                            Press Place to pick up a set's vanilla tiles, then click on the canvas to drop them and inject your textures.
                        </p>
                        <label className="flex items-center gap-2 text-[10px] text-white/60">
                            <input type="checkbox" checked={withCopies} onChange={e => setWithCopies(e.target.checked)} />
                            Include the random copies (a, b, c ...) of each tile
                        </label>

                        {THEATER_MODULES.map(mod => {
                            const sets = moduleSets(mod.id);
                            const isOpenMod = openModule === mod.id;
                            const allFiles = sets.flatMap(s => setFiles(s, withCopies));
                            return (
                                <div key={mod.id} className="rounded-xl border border-white/10 bg-white/[0.03]">
                                    <button
                                        onClick={() => setOpenModule(isOpenMod ? null : mod.id)}
                                        className="w-full flex items-center justify-between px-3 py-2 text-left"
                                    >
                                        <span className="flex items-center gap-2">
                                            {isOpenMod ? <ChevronDown size={14} className="text-white/50" /> : <ChevronRight size={14} className="text-white/50" />}
                                            <span className={`text-[11px] font-bold ${mod.later ? 'text-white/40' : 'text-white'}`}>{mod.label}</span>
                                        </span>
                                        <span className="text-[9px] text-white/40">
                                            {mod.later ? 'later phase' : `${sets.length} sets`}
                                        </span>
                                    </button>
                                    {isOpenMod && (
                                        <div className="px-3 pb-3 space-y-2">
                                            <p className="text-[10px] text-white/50">{mod.description}</p>
                                            {mod.slots.length > 0 && (
                                                <p className="text-[10px] text-white/40">
                                                    Uses materials: {mod.slots.map(sl => MATERIAL_SLOTS.find(m => m.id === sl)?.label).join(', ')}
                                                </p>
                                            )}
                                            {mod.id === 'ground' && (
                                                <p className="text-[10px] text-amber-300/90">
                                                    These are the vanilla LAT tiles (finished art). For injecting your textures into LAT shapes, the LATs button in the toolbar gives clean two-colour templates.
                                                </p>
                                            )}
                                            {sets.length > 1 && (
                                                <button
                                                    disabled={!!busy}
                                                    onClick={() => place(allFiles, `${mod.label} (${allFiles.length} files)`, mod.id)}
                                                    className="w-full py-1.5 rounded-lg bg-sky-600/80 hover:bg-sky-500 disabled:opacity-40 text-white text-[10px] font-bold"
                                                >
                                                    Place the whole module ({allFiles.length} files)
                                                </button>
                                            )}
                                            {sets.map(set => {
                                                const key = `${set.index}-${set.prefix}`;
                                                const files = setFiles(set, withCopies);
                                                const shown = openSet === key;
                                                return (
                                                    <div key={key} className="rounded-lg bg-black/20 border border-white/5 p-2">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <button onClick={() => setOpenSet(shown ? null : key)} className="text-left flex-1 min-w-0">
                                                                <div className="text-[11px] font-semibold text-white truncate">
                                                                    {set.name} <span className="text-white/40 font-mono">({set.prefix})</span>
                                                                    {LAT_PREFIXES.has(set.prefix.toLowerCase()) && <span className="ml-1 text-[9px] text-amber-300">LAT</span>}
                                                                </div>
                                                                <div className="text-[9px] text-white/40 truncate">{describeSet(set)}</div>
                                                            </button>
                                                            <button
                                                                onClick={() => setOpenSet(shown ? null : key)}
                                                                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[9px] text-white/80"
                                                            >
                                                                {shown ? 'Hide' : 'Show'}
                                                            </button>
                                                            <button
                                                                disabled={!!busy}
                                                                onClick={() => place(files, `${set.name} (${files.length} files)`, mod.id)}
                                                                className="px-2 py-1 rounded bg-sky-600/80 hover:bg-sky-500 disabled:opacity-40 text-[9px] font-bold text-white"
                                                                title="Pick up these vanilla tiles; click on the canvas to drop them"
                                                            >
                                                                Place
                                                            </button>
                                                        </div>
                                                        {shown && (
                                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                                {files.slice(0, 64).map(v => <StockThumb key={v.file} file={v.file} palette={thumbPalette} />)}
                                                                {files.length > 64 && <span className="text-[9px] text-white/40 self-center">+{files.length - 64} more</span>}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                            {sets.length === 0 && !mod.later && <p className="text-[10px] text-white/40">No sets in this module.</p>}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </>
                )}

                {tab === 'materials' && (
                    <>
                        <p className="text-[10px] text-white/50 leading-snug">
                            A material is one of your layers. Give each slot a layer once (saved with your project).
                            Ground tiles placed from this panel carry a hidden number map: each coloured square below is one material.
                        </p>
                        <div className="rounded-lg bg-emerald-900/20 border border-emerald-500/30 p-2 space-y-1.5">
                            <div className="text-[11px] font-bold text-emerald-200">Paint by numbers</div>
                            <p className="text-[10px] text-white/60 leading-snug">
                                Puts every material's layer into its own part of the Theater tiles in one go: LATs, shores, roads, cliffs and
                                waterfalls are split into their materials like Theater Forge does (road paint and foam keep the game's look). Edges are blended across tile borders, so a transition stays one line from tile to tile.
                                Painting again starts from the vanilla tiles. With tiles selected, only those are painted.
                            </p>
                            <label className="flex items-center gap-2 text-[10px] text-white/60" title="How wide the blend between two materials is, in pixels (0 = hard pixel edge)">
                                <span className="w-20">Edge blend</span>
                                <input type="range" min={0} max={12} value={softness} onChange={e => setSoftness(Number(e.target.value))} className="flex-1" />
                                <span className="w-8 text-right tabular-nums">{softness}px</span>
                            </label>
                            <label className="flex items-center gap-2 text-[10px] text-white/60" title="How wobbly the edges between materials are">
                                <span className="w-20">Edge roughness</span>
                                <input type="range" min={0} max={100} value={roughness} onChange={e => setRoughness(Number(e.target.value))} className="flex-1" />
                                <span className="w-8 text-right tabular-nums">{roughness}</span>
                            </label>
                            <label className="flex items-center gap-2 text-[10px] text-white/60" title="Rock wall (and a bit of water) keeps the game's light and shadow, so cliff faces stay 3D">
                                <span className="w-20">Cliff shading</span>
                                <input type="range" min={0} max={100} value={cliffShading} onChange={e => setCliffShading(Number(e.target.value))} className="flex-1" />
                                <span className="w-8 text-right tabular-nums">{cliffShading}</span>
                            </label>
                            <button
                                disabled={!onPaintByNumbers || paintTileCount === 0 || !!busy}
                                onClick={async () => { setBusy('paint'); try { await onPaintByNumbers?.({ softness, roughness, cliffShading }); } finally { setBusy(null); } }}
                                className="w-full py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-bold"
                            >
                                {paintTileCount === 0 ? 'Place a module first' : `Paint ${paintTileCount} Theater tiles`}
                            </button>
                        </div>
                        {MATERIAL_SLOTS.map(slot => {
                            const chosen = materials[slot.id] || '';
                            const ov = layerOptions.find(o => o.id === chosen);
                            const usedBy = THEATER_MODULES.filter(m => m.slots.includes(slot.id)).map(m => m.label.replace(/^\d+\.\s*/, ''));
                            return (
                                <div key={slot.id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] border border-white/5 p-2">
                                    <div className="w-3 self-stretch rounded-sm flex-shrink-0" style={{ background: rgbCss(SLOT_KEY_COLORS[slot.id]) }} title="This material's colour in the number map" />
                                    <div className="w-10 h-10 rounded bg-black/40 border border-white/10 overflow-hidden flex-shrink-0">
                                        {ov?.src && !ov.src.startsWith('3d-obj:') && <img src={ov.src} alt="" className="w-full h-full object-cover" />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="text-[11px] font-bold text-white">{slot.label}</div>
                                        <div className="text-[9px] text-white/40 truncate" title={slot.hint}>{slot.hint}{usedBy.length ? ` · ${usedBy.join(', ')}` : ''}</div>
                                    </div>
                                    <select
                                        value={chosen}
                                        onChange={e => onChangeMaterials({ ...materials, [slot.id]: e.target.value || null })}
                                        className="bg-black/40 border border-white/10 rounded px-1 py-1 text-[10px] text-white max-w-[150px]"
                                    >
                                        <option value="">(no layer)</option>
                                        {layerOptions.map(o => <option key={o.id} value={o.id}>{o.name || o.id}</option>)}
                                    </select>
                                </div>
                            );
                        })}
                        {layerOptions.length === 0 && <p className="text-[10px] text-amber-300">Add a layer (texture) in the Layers panel first, then pick it here.</p>}
                    </>
                )}
            </div>
        </DraggableContainer>
    );
};
