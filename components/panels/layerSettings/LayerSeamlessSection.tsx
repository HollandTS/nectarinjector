import React from 'react';
import { ProjectOverlay } from '../../../types';
import { CollapsibleSection } from './CollapsibleSection';
import { FilterSlider } from '../../ui/FilterSlider';
import { DEFAULT_LAYER_SEAMLESS, LayerSeamlessSettings, makeLayerSeamless, tiledPreview } from '../../../utils/layerSeamless';

interface LayerSeamlessSectionProps {
    ov: ProjectOverlay;
    onUpdateOverlay: (id: string, updates: Partial<ProjectOverlay>, isTemporary?: boolean) => void;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
    return new Promise(res => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = src;
    });
}

/**
 * "Seamless maker" for a repeating layer: makes the layer's own picture tile without seams.
 * Shows a 2 x 2 repeat before and after, and bakes the result into the layer (Undo puts the
 * picture from before back).
 */
export const LayerSeamlessSection: React.FC<LayerSeamlessSectionProps> = ({ ov, onUpdateOverlay }) => {
    const stored = (ov.filters as any).layerSeamless as LayerSeamlessSettings | undefined;
    const [s, setS] = React.useState<LayerSeamlessSettings>({ ...DEFAULT_LAYER_SEAMLESS, ...(stored || {}) });
    const [before, setBefore] = React.useState<string | null>(null);
    const [after, setAfter] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);
    const [showAfter, setShowAfter] = React.useState(true);
    const undoSrc = (ov.filters as any).layerSeamlessUndoSrc as string | undefined;
    const resultRef = React.useRef<HTMLCanvasElement | null>(null);

    React.useEffect(() => {
        let cancelled = false;
        const t = setTimeout(async () => {
            if (!ov.src || ov.src.startsWith('3d-obj:')) return;
            const img = await loadImg(ov.src);
            if (!img || cancelled) return;
            // Work on a copy no bigger than 512 px for the live preview
            const scale = Math.min(1, 512 / Math.max(img.width, img.height));
            const pc = document.createElement('canvas');
            pc.width = Math.max(8, Math.round(img.width * scale));
            pc.height = Math.max(8, Math.round(img.height * scale));
            pc.getContext('2d')!.drawImage(img, 0, 0, pc.width, pc.height);
            const res = makeLayerSeamless(pc, { ...s, patchSize: Math.max(2, s.patchSize * scale) });
            if (cancelled) return;
            setBefore(tiledPreview(pc));
            setAfter(tiledPreview(res));
        }, 250);
        return () => { cancelled = true; clearTimeout(t); };
    }, [ov.src, s]);

    const set = (k: keyof LayerSeamlessSettings, v: any) => setS(prev => ({ ...prev, [k]: v }));

    const apply = async () => {
        if (!ov.src) return;
        setBusy(true);
        try {
            const img = await loadImg(ov.src);
            if (!img) return;
            const res = makeLayerSeamless(img, s);
            resultRef.current = res;
            onUpdateOverlay(ov.id, {
                src: res.toDataURL('image/png'),
                filters: { ...ov.filters, layerSeamless: s, layerSeamlessUndoSrc: ov.src } as any,
            });
        } finally {
            setBusy(false);
        }
    };

    const undo = () => {
        if (!undoSrc) return;
        onUpdateOverlay(ov.id, { src: undoSrc, filters: { ...ov.filters, layerSeamlessUndoSrc: undefined } as any });
    };

    if (ov.type !== 'tiled') {
        return (
            <CollapsibleSection title="Seamless maker" titleColorClass="text-emerald-400" defaultExpanded={false}>
                <p className="text-[10px] text-slate-400">The seamless maker works on repeating (tiled) layers.</p>
            </CollapsibleSection>
        );
    }

    return (
        <CollapsibleSection title="Seamless maker" titleColorClass="text-emerald-400" defaultExpanded={false}>
            <p className="text-[10px] text-slate-400 leading-snug">
                Makes this layer's own picture repeat without seams. It changes the picture itself, so injection, Paint and 3D planes all get the seamless version. Chaos shuffle still works on top.
            </p>
            <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setShowAfter(false)} className={`text-[10px] py-1 rounded ${!showAfter ? 'bg-slate-600 text-white' : 'bg-slate-800 text-slate-400'}`}>Now (2 x 2)</button>
                <button type="button" onClick={() => setShowAfter(true)} className={`text-[10px] py-1 rounded ${showAfter ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-400'}`}>Seamless (2 x 2)</button>
            </div>
            <div className="rounded-lg overflow-hidden border border-slate-700 bg-black/40 flex justify-center">
                {(showAfter ? after : before) ? (
                    <img src={(showAfter ? after : before)!} alt="Repeat preview" className="w-full max-w-[220px]" style={{ imageRendering: 'pixelated' }} />
                ) : (
                    <div className="text-[10px] text-slate-500 p-4">Making the preview...</div>
                )}
            </div>
            <label className="text-[10px] text-slate-400 font-bold uppercase block">Edge style</label>
            <div className="grid grid-cols-3 gap-1">
                {([['patches', 'Crisp patches'], ['soft', 'Soft blend'], ['mirror', 'Mirror']] as const).map(([k, label]) => (
                    <button key={k} type="button" onClick={() => set('style', k)}
                        className={`text-[10px] py-1 rounded border ${s.style === k ? 'bg-emerald-700 border-emerald-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400'}`}>
                        {label}
                    </button>
                ))}
            </div>
            <FilterSlider label="Edge width (%)" min={5} max={50} value={s.edgeWidth} defaultValue={DEFAULT_LAYER_SEAMLESS.edgeWidth} onChange={v => set('edgeWidth', v)} />
            {s.style === 'patches' && (
                <FilterSlider label="Patch size (px)" min={2} max={40} value={s.patchSize} defaultValue={DEFAULT_LAYER_SEAMLESS.patchSize} onChange={v => set('patchSize', v)} />
            )}
            <FilterSlider label="Even out light (%)" min={0} max={100} value={s.evenLight} defaultValue={DEFAULT_LAYER_SEAMLESS.evenLight} onChange={v => set('evenLight', v)} />
            <FilterSlider label="Light size (%)" min={5} max={50} value={s.lightRadius} defaultValue={DEFAULT_LAYER_SEAMLESS.lightRadius} onChange={v => set('lightRadius', v)} />
            <FilterSlider label="Edge colour match (%)" min={0} max={100} value={s.colorMatch} defaultValue={DEFAULT_LAYER_SEAMLESS.colorMatch} onChange={v => set('colorMatch', v)} />
            <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={apply}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-black">
                    {busy ? 'Working...' : 'Make this layer seamless'}
                </button>
                <button type="button" disabled={!undoSrc} onClick={undo}
                    className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-slate-200 text-xs font-bold"
                    title="Puts the picture from before the last 'Make seamless' back">
                    Undo
                </button>
            </div>
        </CollapsibleSection>
    );
};
