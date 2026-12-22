import React from 'react';
import DraggableContainer from '../DraggableContainer';
import { X, ChevronDown, ChevronRight, Layers, Palette, Map as MapIcon } from 'lucide-react';
import type { ProjectOverlay, CanvasImage, ThreeDObject } from '../../types';
import { PREVIEW_PAIRS, renderMapPreview, renderWaterPreview } from '../../utils/mapPreview';
import { loadLayoutTemplate } from '../../utils/theaterLayout';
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
    onPaintByNumbers?: (opts?: { softness?: number; roughness?: number; cliffShading?: number; use3DCliffs?: boolean; shore?: { beachWidth: number; beachWobble: number; wetSand: number; foam: number } }) => Promise<void>;
    paintTileCount?: number;
    selectedPaintCount?: number;
    images?: CanvasImage[];
    threeDObjects?: ThreeDObject[];
    isPlacing?: boolean;
    onBuild3DCliffs?: (opts?: { wallRun?: number; roughness?: number }) => void;
    has3DCliffs?: boolean;
    onSetModuleHidden?: (moduleId: string, hidden: boolean) => void;
    onRemoveModule?: (moduleId: string) => void;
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
    isOpen, onClose, palette, overlays, materials, onChangeMaterials, onPlaceFiles, onOpenLats, onPaintByNumbers, threeDObjects = [], paintTileCount = 0, selectedPaintCount = 0, images = [], isPlacing = false, onSetModuleHidden, onRemoveModule, onBuild3DCliffs, has3DCliffs = false,
}) => {
    const [catalog, setCatalog] = React.useState<TheaterCatalog | null>(null);
    const [loadError, setLoadError] = React.useState<string | null>(null);
    const [tab, setTab] = React.useState<'modules' | 'materials' | 'preview'>('modules');
    const [pvPair, setPvPair] = React.useState('green');
    const [pvMode, setPvMode] = React.useState<'ground' | 'water'>('ground');
    const [pvSize, setPvSize] = React.useState(20);
    const [pvFill, setPvFill] = React.useState(45);
    const [pvSeed, setPvSeed] = React.useState(1);
    const [pvResult, setPvResult] = React.useState<{ src: string; missing: string[]; placed: number } | null>(null);
    const [pvBusy, setPvBusy] = React.useState(false);
    const makePreview = React.useCallback(async (seed: number) => {
        setPvBusy(true);
        try {
            const res = pvMode === 'water'
                ? await renderWaterPreview(images, (await loadLayoutTemplate('water').catch(() => ({}))) as any, seed)
                : await renderMapPreview(images, pvPair, pvSize, pvFill / 100, seed);
            setPvResult({ src: res.canvas.toDataURL('image/png'), missing: res.missing, placed: res.placed });
        } finally {
            setPvBusy(false);
        }
    }, [images, pvPair, pvSize, pvFill, pvMode]);
    const [pvRepaint, setPvRepaint] = React.useState(false);
    React.useEffect(() => {
        if (!pvRepaint) return;
        setPvRepaint(false);
        makePreview(pvSeed);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [images]);
    const [openModule, setOpenModule] = React.useState<TheaterModuleId | null>('ground');
    const [openSet, setOpenSet] = React.useState<string | null>(null);
    const [withCopies, setWithCopies] = React.useState(true);
    const [softness, setSoftness] = React.useState(2);
    const [roughness, setRoughness] = React.useState(60);
    const [cliffShading, setCliffShading] = React.useState(70);
    const [beachWidth, setBeachWidth] = React.useState(6);
    const [beachWobble, setBeachWobble] = React.useState(60);
    const [wetSand, setWetSand] = React.useState(50);
    const [foam, setFoam] = React.useState(50);
    const shoreOpts = { beachWidth, beachWobble: beachWobble / 100, wetSand: wetSand / 100, foam: foam / 100 };
    const hasShoreTiles = images.some(i => /^(shore|wslope)/i.test(i.name || ''));
    const [matModule, setMatModule] = React.useState<string>('all');
    const [use3DCliffs, setUse3DCliffs] = React.useState(true);
    const [wallSteep, setWallSteep] = React.useState(78);
    const [rockRough, setRockRough] = React.useState(50);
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

    const isLiveMaterial = (v: string | null | undefined) => !!v && (v.startsWith('3d:') ? threeDObjects.some(o => o.id === v.slice(3)) : overlays.some(o => o.id === v));
    const assignedCount = MATERIAL_SLOTS.filter(sl => isLiveMaterial(materials[sl.id])).length;
    const planeOptions = threeDObjects.filter(o => o.glbUrl.startsWith('procedural://plane'));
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
            className={`bg-[#0d1117]/95 border border-white/10 rounded-2xl shadow-2xl backdrop-blur-xl flex flex-col z-[1000] max-h-[92vh] overflow-hidden transition-opacity duration-150 ${isPlacing ? 'opacity-20 pointer-events-none' : ''}`}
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
                <button onClick={() => setTab('preview')} className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1 ${tab === 'preview' ? 'text-sky-300 border-b-2 border-sky-400 bg-white/5' : 'text-white/40 hover:text-white/70'}`}>
                    <MapIcon size={12} /> Map preview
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
                                            {(() => {
                                                const onCanvas = images.filter(i => i.theaterModule === mod.id);
                                                if (onCanvas.length === 0) return null;
                                                const allHidden = onCanvas.every(i => i.hidden);
                                                return (
                                                    <div className="flex items-center gap-2 rounded-lg bg-black/30 border border-white/5 px-2 py-1.5">
                                                        <span className="flex-1 text-[10px] text-white/60">{onCanvas.length} tiles of this module on the canvas{allHidden ? ' (hidden)' : ''}</span>
                                                        <button
                                                            onClick={() => onSetModuleHidden?.(mod.id, !allHidden)}
                                                            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[9px] text-white/80"
                                                            title={allHidden ? 'Show these tiles again' : 'Hide these tiles (they stay in the project and in the export)'}
                                                        >
                                                            {allHidden ? 'Show' : 'Hide'}
                                                        </button>
                                                        <button
                                                            onClick={() => onRemoveModule?.(mod.id)}
                                                            className="px-2 py-1 rounded bg-red-700/70 hover:bg-red-600 text-[9px] font-bold text-white"
                                                            title="Remove all tiles of this module from the canvas (Undo brings them back)"
                                                        >
                                                            Remove
                                                        </button>
                                                    </div>
                                                );
                                            })()}
                                            {mod.slots.length > 0 && (
                                                <p className="text-[10px] text-white/40">
                                                    Uses materials: {mod.slots.map(sl => MATERIAL_SLOTS.find(m => m.id === sl)?.label).join(', ')}
                                                </p>
                                            )}
                                            {mod.id === 'cliffs' && (
                                                <div className="rounded-lg bg-amber-900/20 border border-amber-500/30 p-2 space-y-1.5">
                                                    <div className="text-[11px] font-bold text-amber-200">3D cliffs</div>
                                                    <p className="text-[10px] text-white/60 leading-snug">
                                                        Builds one 3D rock-and-ground mesh from the heights of the placed cliff tiles, like Theater Forge: the rock wall starts exactly at
                                                        each cliff's rim, plateaus inside a cliff ring stay high. It gets your Cliff top (or Clear) and Rock wall materials; tune it in the 3D panel.
                                                        Then Paint with "Rock walls from the 3D cliffs" puts the lit rock into the cliff tiles.
                                                    </p>
                                                    <label className="flex items-center gap-2 text-[10px] text-white/60">
                                                        <span className="w-20">Wall steepness</span>
                                                        <input type="range" min={0} max={100} value={wallSteep} onChange={e => setWallSteep(Number(e.target.value))} className="flex-1" />
                                                        <span className="w-6 text-right tabular-nums">{wallSteep}</span>
                                                    </label>
                                                    <label className="flex items-center gap-2 text-[10px] text-white/60">
                                                        <span className="w-20">Rock roughness</span>
                                                        <input type="range" min={0} max={100} value={rockRough} onChange={e => setRockRough(Number(e.target.value))} className="flex-1" />
                                                        <span className="w-6 text-right tabular-nums">{rockRough}</span>
                                                    </label>
                                                    <button
                                                        onClick={() => onBuild3DCliffs?.({ wallRun: 0.08 + (1 - wallSteep / 100) * 0.6, roughness: rockRough / 100 })}
                                                        className="w-full py-1.5 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-white text-[10px] font-bold"
                                                    >
                                                        {has3DCliffs ? 'Build the 3D cliffs again' : 'Build 3D cliffs from the placed cliff tiles'}
                                                    </button>
                                                </div>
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

                {tab === 'preview' && (
                    <>
                        <p className="text-[10px] text-white/50 leading-snug">
                            A random little map made from the tiles on your canvas, with the game's LAT rule (each LAT goes where its sides touch clear),
                            and the random copies mixed in. Use it to check that your painted LATs, ground and clear fit together and don't repeat too much.
                        </p>
                        <div className="grid grid-cols-2 gap-1">
                            <button onClick={() => setPvMode('ground')} className={`text-[10px] py-1 rounded ${pvMode === 'ground' ? 'bg-sky-700 text-white' : 'bg-white/5 text-white/50'}`}>Ground + LATs</button>
                            <button onClick={() => setPvMode('water')} className={`text-[10px] py-1 rounded ${pvMode === 'water' ? 'bg-sky-700 text-white' : 'bg-white/5 text-white/50'}`}>Water and shores</button>
                        </div>
                        {pvMode === 'water' && (
                            <p className="text-[10px] text-white/50 leading-snug">
                                Your shore pieces in Theater Forge's shore layout, with water filled in on their water side and clear land on the other side. Needs the Water module (shores and water) and clear tiles on the canvas.
                            </p>
                        )}
                        {pvMode === 'water' && (
                            <div className="flex gap-1">
                                <button disabled={pvBusy} onClick={() => makePreview(pvSeed)} className="flex-1 py-1.5 rounded-lg bg-sky-600/80 hover:bg-sky-500 disabled:opacity-40 text-white text-[10px] font-bold">Make map</button>
                                <button disabled={pvBusy} onClick={() => { const s2 = pvSeed + 1; setPvSeed(s2); makePreview(s2); }} className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-[10px]">Mix the water tiles</button>
                            </div>
                        )}
                        <div className={`grid grid-cols-2 gap-2 text-[10px] text-white/70 ${pvMode === 'water' ? 'hidden' : ''}`}>
                            <label className="flex flex-col gap-1">Ground
                                <select value={pvPair} onChange={e => setPvPair(e.target.value)} className="bg-black/40 border border-white/10 rounded px-1 py-1 text-white">
                                    {PREVIEW_PAIRS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                                </select>
                            </label>
                            <label className="flex flex-col gap-1">Map size: {pvSize} x {pvSize} cells
                                <input type="range" min={8} max={40} value={pvSize} onChange={e => setPvSize(Number(e.target.value))} />
                            </label>
                            <label className="flex flex-col gap-1">Amount of ground: {pvFill}%
                                <input type="range" min={10} max={90} value={pvFill} onChange={e => setPvFill(Number(e.target.value))} />
                            </label>
                            <div className="flex items-end gap-1">
                                <button disabled={pvBusy} onClick={() => makePreview(pvSeed)} className="flex-1 py-1.5 rounded-lg bg-sky-600/80 hover:bg-sky-500 disabled:opacity-40 text-white font-bold">Make map</button>
                                <button disabled={pvBusy} onClick={() => { const s2 = pvSeed + 1; setPvSeed(s2); makePreview(s2); }} className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white">New map</button>
                            </div>
                        </div>
                        <div className="rounded-lg bg-emerald-900/20 border border-emerald-500/30 p-2 space-y-1.5">
                            <div className="text-[10px] font-bold text-emerald-200">LAT edges (same as in Materials)</div>
                            <label className="flex items-center gap-2 text-[10px] text-white/60">
                                <span className="w-20">Edge blend</span>
                                <input type="range" min={0} max={12} value={softness} onChange={e => setSoftness(Number(e.target.value))} className="flex-1" />
                                <span className="w-8 text-right tabular-nums">{softness}px</span>
                            </label>
                            <label className="flex items-center gap-2 text-[10px] text-white/60">
                                <span className="w-20">Edge wobble</span>
                                <input type="range" min={0} max={100} value={roughness} onChange={e => setRoughness(Number(e.target.value))} className="flex-1" />
                                <span className="w-8 text-right tabular-nums">{roughness}</span>
                            </label>
                            <button
                                disabled={!onPaintByNumbers || paintTileCount === 0 || assignedCount === 0 || !!busy || pvBusy}
                                onClick={async () => {
                                    setBusy('paint');
                                    try { setPvRepaint(true); await onPaintByNumbers?.({ softness, roughness, cliffShading, use3DCliffs: has3DCliffs && use3DCliffs, shore: shoreOpts }); }
                                    finally { setBusy(null); }
                                }}
                                className="w-full py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-bold"
                            >
                                {assignedCount === 0 ? 'Pick materials first (Materials tab)' : 'Paint again and update this map'}
                            </button>
                        </div>
                        {pvResult && (
                            <>
                                {pvResult.missing.length > 0 && (
                                    <p className="text-[10px] text-amber-300">
                                        {pvResult.missing.length} tile{pvResult.missing.length === 1 ? ' is' : 's are'} not on the canvas, so {pvResult.missing.length === 1 ? 'it shows' : 'they show'} as holes: {pvResult.missing.slice(0, 8).join(', ')}{pvResult.missing.length > 8 ? ' ...' : ''}.
                                        Place the Ground + LATs module (with copies) to fill them.
                                    </p>
                                )}
                                <div className="rounded-lg bg-black/40 border border-white/10 overflow-auto max-h-[60vh]">
                                    <img src={pvResult.src} alt="Map preview" style={{ imageRendering: 'pixelated', maxWidth: 'none' }} />
                                </div>
                            </>
                        )}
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
                                Painting again starts from the vanilla tiles, so you can paint as often as you like. With tiles selected, only those are painted (click an empty spot on the canvas to clear the selection).
                            </p>
                            <label className="flex items-center gap-2 text-[10px] text-white/60" title="How wide the blend between two materials is, in pixels (0 = hard pixel edge)">
                                <span className="w-20">Edge blend</span>
                                <input type="range" min={0} max={12} value={softness} onChange={e => setSoftness(Number(e.target.value))} className="flex-1" />
                                <span className="w-8 text-right tabular-nums">{softness}px</span>
                            </label>
                            <label className="flex items-center gap-2 text-[10px] text-white/60" title="How much the LAT edges wobble into natural curves (they stay exact at the tile borders, so tiles still fit any neighbour)">
                                <span className="w-20">Edge wobble</span>
                                <input type="range" min={0} max={100} value={roughness} onChange={e => setRoughness(Number(e.target.value))} className="flex-1" />
                                <span className="w-8 text-right tabular-nums">{roughness}</span>
                            </label>
                            <label className="flex items-center gap-2 text-[10px] text-white/60" title="Rock wall (and a bit of water) keeps the game's light and shadow, so cliff faces stay 3D">
                                <span className="w-20">Cliff shading</span>
                                <input type="range" min={0} max={100} value={cliffShading} onChange={e => setCliffShading(Number(e.target.value))} className="flex-1" />
                                <span className="w-8 text-right tabular-nums">{cliffShading}</span>
                            </label>
                            {hasShoreTiles && (
                                <div className="rounded-md bg-sky-900/20 border border-sky-500/20 p-1.5 space-y-1">
                                    <div className="text-[10px] font-bold text-sky-200">Shorelines (shore tiles)</div>
                                    {([
                                        ['Beach width', beachWidth, setBeachWidth, 0, 20, 'px', 'Land next to the water becomes a beach of the Shore sand material (0 = no beach)'],
                                        ['Beach wobble', beachWobble, setBeachWobble, 0, 100, '', 'How much the beach width changes along the coast'],
                                        ['Wet sand', wetSand, setWetSand, 0, 100, '', 'Darker wet band right at the water'],
                                        ['Foam', foam, setFoam, 0, 100, '', 'Light broken foam line on the water at the coast'],
                                    ] as const).map(([label, val, setter, mn, mx, unit, tip]) => (
                                        <label key={label} className="flex items-center gap-2 text-[10px] text-white/60" title={tip}>
                                            <span className="w-20">{label}</span>
                                            <input type="range" min={mn} max={mx} value={val} onChange={e => (setter as (n: number) => void)(Number(e.target.value))} className="flex-1" />
                                            <span className="w-8 text-right tabular-nums">{val}{unit}</span>
                                        </label>
                                    ))}
                                    {!materials.shoresand && <p className="text-[9px] text-amber-300/80">Pick a Shore sand material to get the beach band.</p>}
                                </div>
                            )}
                            {has3DCliffs && (
                                <label className="flex items-center gap-2 text-[10px] text-white/70" title="Rock wall pixels are taken from the 3D cliffs in the 3D view (lit rock) instead of the flat Rock wall layer">
                                    <input type="checkbox" checked={use3DCliffs} onChange={e => setUse3DCliffs(e.target.checked)} />
                                    Rock walls from the 3D cliffs
                                </label>
                            )}
                            {assignedCount === 0 && paintTileCount > 0 && (
                                <p className="text-[10px] text-amber-300">Pick a layer for at least one material below first (for example Clear and Green), then press Paint.</p>
                            )}
                            <button
                                disabled={!onPaintByNumbers || paintTileCount === 0 || assignedCount === 0 || !!busy}
                                onClick={async () => { setBusy('paint'); try { await onPaintByNumbers?.({ softness, roughness, cliffShading, use3DCliffs: has3DCliffs && use3DCliffs, shore: shoreOpts }); } finally { setBusy(null); } }}
                                className="w-full py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-bold"
                            >
                                {paintTileCount === 0 ? 'Place a module first' : assignedCount === 0 ? 'No materials picked yet' : selectedPaintCount > 0 ? `Paint the ${selectedPaintCount} selected tiles (of ${paintTileCount})` : `Paint all ${paintTileCount} Theater tiles`}
                            </button>
                        </div>
                        <label className="flex items-center gap-2 text-[10px] text-white/60">
                            <span>Show materials of</span>
                            <select value={matModule} onChange={e => setMatModule(e.target.value)} className="flex-1 bg-black/40 border border-white/10 rounded px-1 py-1 text-[10px] text-white">
                                <option value="all">All modules</option>
                                {THEATER_MODULES.filter(m => m.slots.length > 0).map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                            </select>
                        </label>
                        {MATERIAL_SLOTS.filter(slot => matModule === 'all' || (THEATER_MODULES.find(m => m.id === matModule)?.slots || []).includes(slot.id)).map(slot => {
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
                                        <optgroup label="Layers (flat)">
                                            {layerOptions.map(o => <option key={o.id} value={o.id}>{o.name || o.id}</option>)}
                                        </optgroup>
                                        {planeOptions.length > 0 && (
                                            <optgroup label="3D planes (lit, with height)">
                                                {planeOptions.map(o => <option key={o.id} value={`3d:${o.id}`}>3D: {o.name || o.id}</option>)}
                                            </optgroup>
                                        )}
                                    </select>
                                </div>
                            );
                        })}
                        <p className="text-[10px] text-sky-200/80 leading-snug">
                            Tip for realistic ground: turn a layer into a 3D plane, give it height and mesh detail, then pick it here (it shows as "3D: ...").
                            Paint repeats the lit 3D plane over every tile, cell by cell, so make the texture seamless first. The 3D view must be on.
                        </p>
                        {layerOptions.length === 0 && <p className="text-[10px] text-amber-300">Add a layer (texture) in the Layers panel first, then pick it here.</p>}
                    </>
                )}
            </div>
        </DraggableContainer>
    );
};
