import React from 'react';
import DraggableContainer from '../DraggableContainer';
import { FilterSlider } from '../ui/FilterSlider';
import type { CanvasImage, ProjectOverlay } from '../../types';
import { getImageDrawPos } from '../../utils/geoUtils';
import { DEFAULT_RECOLOR, type RecolorSettings, type ColorStats, colorStatsOf, recolorCanvas, loadImg, isNeutral } from '../../utils/tileRecolor';
import type { PaletteColor } from '../../utils/westwoodPaletteParser';
import { LucideX, LucidePalette, LucidePipette, LucideRotateCcw } from 'lucide-react';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    selected: CanvasImage[];
    overlays: ProjectOverlay[];
    cellW: number;
    cellH: number;
    getPalette: () => Promise<PaletteColor[] | null>;
    onApply: (s: RecolorSettings, source: ColorStats | null, target: ColorStats | null, keepToPalette: boolean) => Promise<void>;
}

type SourceKind = 'none' | 'layer' | 'tiles';

const PREVIEW_W = 340, PREVIEW_H = 210;

export const TileRecolorPanel: React.FC<Props> = ({ isOpen, onClose, selected, overlays, cellW, cellH, getPalette, onApply }) => {
    const [s, setS] = React.useState<RecolorSettings>({ ...DEFAULT_RECOLOR });
    const [pal, setPal] = React.useState(false);
    const [keepPal, setKeepPal] = React.useState(false);
    const [before, setBefore] = React.useState(false);
    const [srcKind, setSrcKind] = React.useState<SourceKind>('none');
    const [layerId, setLayerId] = React.useState<string>('');
    const [pickedTiles, setPickedTiles] = React.useState<{ srcs: string[]; label: string } | null>(null);
    const [sourceStats, setSourceStats] = React.useState<ColorStats | null>(null);
    const [targetStats, setTargetStats] = React.useState<ColorStats | null>(null);
    const [busy, setBusy] = React.useState(false);
    const [palette, setPalette] = React.useState<PaletteColor[] | null>(null);
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const imgCache = React.useRef(new Map<string, HTMLImageElement | null>());
    const set = (patch: Partial<RecolorSettings>) => setS(prev => ({ ...prev, ...patch }));

    const layers = overlays.filter(o => !!o.src);
    const selKey = selected.map(i => i.id + ':' + i.src.length).join('|');

    // colours of the tiles being changed (all together, so they move the same way)
    React.useEffect(() => {
        if (!isOpen || selected.length === 0) { setTargetStats(null); return; }
        let live = true;
        colorStatsOf(selected.slice(0, 200).map(i => i.src)).then(st => { if (live) setTargetStats(st); });
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, selKey]);

    // colours to take over
    React.useEffect(() => {
        let live = true;
        if (srcKind === 'layer') {
            const ov = layers.find(o => o.id === layerId) || layers[0];
            if (ov && ov.id !== layerId) setLayerId(ov.id);
            if (ov?.src) colorStatsOf([ov.src]).then(st => { if (live) setSourceStats(st); }); else setSourceStats(null);
        } else if (srcKind === 'tiles' && pickedTiles) {
            colorStatsOf(pickedTiles.srcs).then(st => { if (live) setSourceStats(st); });
        } else setSourceStats(null);
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [srcKind, layerId, pickedTiles, overlays.length]);

    React.useEffect(() => {
        if (!pal || palette) return;
        getPalette().then(setPalette);
    }, [pal, palette, getPalette]);

    // preview: the selected tiles as they sit on the canvas
    React.useEffect(() => {
        if (!isOpen) return;
        let live = true;
        const t = setTimeout(async () => {
            const cv = canvasRef.current;
            if (!cv) return;
            const ctx = cv.getContext('2d')!;
            ctx.clearRect(0, 0, cv.width, cv.height);
            const tiles = selected.slice(0, 80);
            if (tiles.length === 0) return;
            const boxes = tiles.map(img => {
                const p = getImageDrawPos(img, cellW, cellH);
                const x = p.x + (img.offsetX || 0), y = p.y + (img.offsetY || 0);
                return { img, x, y, w: img.width, h: img.height };
            });
            const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y));
            const x1 = Math.max(...boxes.map(b => b.x + b.w)), y1 = Math.max(...boxes.map(b => b.y + b.h));
            const sc = Math.min(4, PREVIEW_W / Math.max(1, x1 - x0), PREVIEW_H / Math.max(1, y1 - y0));
            const ox = (PREVIEW_W - (x1 - x0) * sc) / 2, oy = (PREVIEW_H - (y1 - y0) * sc) / 2;
            ctx.imageSmoothingEnabled = false;
            const sorted = [...boxes].sort((a, b) => (a.img.gridX + a.img.gridY) - (b.img.gridX + b.img.gridY));
            for (const b of sorted) {
                if (!live) return;
                let im = imgCache.current.get(b.img.src);
                if (im === undefined) { im = await loadImg(b.img.src); imgCache.current.set(b.img.src, im); }
                if (!im) continue;
                const tc = document.createElement('canvas');
                tc.width = im.width; tc.height = im.height;
                tc.getContext('2d', { willReadFrequently: true })!.drawImage(im, 0, 0);
                if (!before) recolorCanvas(tc, s, srcKind !== 'none' ? sourceStats : null, targetStats, pal ? palette : null);
                else if (pal && palette) recolorCanvas(tc, DEFAULT_RECOLOR, null, null, palette);
                ctx.drawImage(tc, ox + (b.x - x0) * sc, oy + (b.y - y0) * sc, b.w * sc, b.h * sc);
            }
        }, 150);
        return () => { live = false; clearTimeout(t); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, selKey, s, pal, palette, before, sourceStats, targetStats, srcKind, cellW, cellH]);

    if (!isOpen) return null;
    const hasSource = srcKind !== 'none' && !!sourceStats;
    const neutral = isNeutral(s, hasSource) && !keepPal;

    return (
        <DraggableContainer windowId="recolor" dock="right" initialPos={{ x: Math.max(20, window.innerWidth - 400), y: 110 }} initialSize={{ width: 372, height: 700 }}
            className="bg-[#161b22]/97 border border-slate-700/70 rounded-2xl shadow-2xl text-slate-200 overflow-hidden z-[520]">
            <div className="drag-handle flex items-center justify-between px-3 py-2 border-b border-slate-700/60 cursor-move">
                <div>
                    <div className="text-[12px] font-bold">Recolor tiles</div>
                    <div className="text-[10px] text-slate-400">{selected.length > 0 ? `${selected.length} tile${selected.length === 1 ? '' : 's'} selected` : 'Select the tiles to change on the canvas'}</div>
                </div>
                <button onClick={onClose} className="p-1 rounded hover:bg-white/10" title="Close"><LucideX className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
                <div className="relative rounded-lg bg-black/40 border border-slate-800">
                    <canvas ref={canvasRef} width={PREVIEW_W} height={PREVIEW_H} className="block mx-auto" style={{ width: PREVIEW_W, height: PREVIEW_H }} />
                    {selected.length === 0 && <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-500">No tiles selected</div>}
                    <div className="absolute top-1.5 right-1.5 flex gap-1">
                        <button onMouseDown={() => setBefore(true)} onMouseUp={() => setBefore(false)} onMouseLeave={() => setBefore(false)}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${before ? 'bg-white/20 border-white/30' : 'bg-black/60 border-white/10 text-slate-300'}`} title="Hold to see the tiles as they are now">Before</button>
                        <button onClick={() => setPal(!pal)} className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${pal ? 'bg-amber-500/30 text-amber-200 border-amber-500/50' : 'bg-black/60 border-white/10 text-slate-300'}`} title="Show the preview with the current palette (.pal)">
                            <LucidePalette className="w-3 h-3" />Pal
                        </button>
                    </div>
                </div>

                <div className="rounded-lg bg-black/25 border border-slate-800 p-2 space-y-2">
                    <div className="text-[10px] font-bold text-amber-300 uppercase tracking-wider">Colors & Filters</div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                        <FilterSlider label="Bright" min={0} max={200} value={s.brightness} defaultValue={100} onChange={v => set({ brightness: v })} />
                        <FilterSlider label="Contrast" min={0} max={200} value={s.contrast} defaultValue={100} onChange={v => set({ contrast: v })} />
                        <FilterSlider label="Saturation" min={0} max={200} value={s.saturation} defaultValue={100} onChange={v => set({ saturation: v })} />
                        <FilterSlider label="Hue Shift" min={-180} max={180} value={s.hue} defaultValue={0} onChange={v => set({ hue: v })} />
                        <FilterSlider label="Cool / Warm" min={-100} max={100} value={s.temperature} defaultValue={0} onChange={v => set({ temperature: v })} />
                        <FilterSlider label="Sharp / Smooth" min={-100} max={100} value={s.sharpSmooth} defaultValue={0} onChange={v => set({ sharpSmooth: v })} />
                    </div>
                    <div className="flex items-center gap-2">
                        <input type="color" value={s.tintColor} onChange={e => set({ tintColor: e.target.value })} className="h-6 w-9 bg-transparent" title="Tint colour" />
                        <div className="flex-1"><FilterSlider label="Tint" min={0} max={100} value={s.tint} defaultValue={0} onChange={v => set({ tint: v })} /></div>
                    </div>
                </div>

                <div className="rounded-lg bg-black/25 border border-slate-800 p-2 space-y-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-sky-300 uppercase tracking-wider"><LucidePipette className="w-3.5 h-3.5" />Use colours from</div>
                    <div className="grid grid-cols-3 gap-1">
                        {(['none', 'layer', 'tiles'] as SourceKind[]).map(k => (
                            <button key={k} onClick={() => setSrcKind(k)} className={`py-1 rounded text-[10px] font-semibold border ${srcKind === k ? 'bg-sky-600/40 border-sky-500/60 text-white' : 'bg-white/[0.03] border-white/5 text-slate-400 hover:text-white'}`}>
                                {k === 'none' ? 'Nothing' : k === 'layer' ? 'A layer' : 'Tiles'}
                            </button>
                        ))}
                    </div>
                    {srcKind === 'layer' && (
                        layers.length === 0
                            ? <p className="text-[10px] text-slate-500">There are no layers yet. Add one in the Layers workspace.</p>
                            : <select value={layerId} onChange={e => setLayerId(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded px-1 py-1 text-[11px] text-white">
                                {layers.map(o => <option key={o.id} value={o.id}>{o.name || o.id}</option>)}
                            </select>
                    )}
                    {srcKind === 'tiles' && (
                        <div className="space-y-1">
                            <p className="text-[10px] text-slate-400 leading-snug">Select the tiles whose colours you like, press the button, then select the tiles to change.</p>
                            <button disabled={selected.length === 0} onClick={() => setPickedTiles({ srcs: selected.slice(0, 200).map(i => i.src), label: selected.length === 1 ? (selected[0].name || '1 tile') : `${selected.length} tiles` })}
                                className="w-full py-1 rounded bg-sky-700/60 hover:bg-sky-600 disabled:opacity-40 text-[11px] font-semibold">
                                Take colours from the selected tiles
                            </button>
                            {pickedTiles && <p className="text-[10px] text-sky-300">Using colours of: {pickedTiles.label}</p>}
                        </div>
                    )}
                    {srcKind !== 'none' && (
                        <div className="grid grid-cols-2 gap-x-3">
                            <FilterSlider label="Amount" min={0} max={100} value={s.match} defaultValue={100} onChange={v => set({ match: v })} />
                            <FilterSlider label="Contrast too" min={0} max={100} value={s.matchSpread} defaultValue={70} onChange={v => set({ matchSpread: v })} />
                        </div>
                    )}
                    {srcKind !== 'none' && !sourceStats && <p className="text-[10px] text-amber-300/80">{srcKind === 'tiles' ? 'Pick the tiles to take colours from first.' : 'Reading the layer...'}</p>}
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-300" title="Every pixel of the changed tiles is set to the nearest colour of the current palette">
                    <input type="checkbox" checked={keepPal} onChange={e => setKeepPal(e.target.checked)} />
                    Keep to the palette when applying
                </label>
            </div>
            <div className="flex items-center gap-2 p-3 border-t border-slate-700/60">
                <button onClick={() => { setS({ ...DEFAULT_RECOLOR }); setSrcKind('none'); }} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px]" title="Back to no changes"><LucideRotateCcw className="w-3.5 h-3.5" />Reset</button>
                <button
                    disabled={selected.length === 0 || neutral || busy}
                    onClick={async () => { setBusy(true); try { await onApply(s, hasSource ? sourceStats : null, targetStats, keepPal); setS({ ...DEFAULT_RECOLOR, tintColor: s.tintColor }); setSrcKind('none'); imgCache.current.clear(); } finally { setBusy(false); } }}
                    className="flex-1 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-[11px] font-bold">
                    {busy ? 'Applying...' : selected.length > 0 ? `Apply to ${selected.length} tile${selected.length === 1 ? '' : 's'}` : 'Select tiles first'}
                </button>
            </div>
        </DraggableContainer>
    );
};
