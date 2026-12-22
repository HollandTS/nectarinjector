import React from 'react';
import { type ShoreStyle, SHORE_PRESETS, presetStyle, DEFAULT_SHORE_STYLE } from '../../utils/shoreStyle';

type NumKey = { [K in keyof ShoreStyle]: ShoreStyle[K] extends number ? K : never }[keyof ShoreStyle];

interface Row { key: NumKey; label: string; min: number; max: number; step?: number; unit?: string; pct?: boolean; tip: string }

const GROUPS: { title: string; rows: Row[]; color?: { key: 'foamColor' | 'shallowColor'; label: string } }[] = [
    {
        title: 'Beach', rows: [
            { key: 'beachWidth', label: 'Width', min: 0, max: 20, unit: 'px', tip: 'Land next to the water becomes a beach of the Shore sand material (0 = no beach)' },
            { key: 'beachWobble', label: 'Wobble', min: 0, max: 1, step: 0.01, pct: true, tip: 'How much the beach width changes along the coast' },
        ],
    },
    {
        title: 'Wet sand', rows: [
            { key: 'wetSand', label: 'Amount', min: 0, max: 1, step: 0.01, pct: true, tip: 'Darker wet band on the land right at the water' },
            { key: 'wetWidth', label: 'Width', min: 1, max: 16, unit: 'px', tip: 'How far inland the wet band reaches' },
        ],
    },
    {
        title: 'Foam and surf', color: { key: 'foamColor', label: 'Foam colour' }, rows: [
            { key: 'foam', label: 'Foam', min: 0, max: 1, step: 0.01, pct: true, tip: 'Light foam line on the water along the coast' },
            { key: 'foamWidth', label: 'Foam width', min: 1, max: 12, unit: 'px', tip: 'How far the foam reaches out on the water' },
            { key: 'foamBreakup', label: 'Broken up', min: 0, max: 1, step: 0.01, pct: true, tip: '0 = one solid line, higher = foam in patches' },
            { key: 'surfLines', label: 'Surf lines', min: 0, max: 3, tip: 'Extra wave lines further out on the water, following the coast' },
            { key: 'surfSpacing', label: 'Line spacing', min: 3, max: 14, unit: 'px', tip: 'Space between the surf lines' },
            { key: 'surfStrength', label: 'Line strength', min: 0, max: 1, step: 0.01, pct: true, tip: 'How bright the surf lines are' },
        ],
    },
    {
        title: 'Shallow water', color: { key: 'shallowColor', label: 'Shallow colour' }, rows: [
            { key: 'shallow', label: 'Amount', min: 0, max: 1, step: 0.01, pct: true, tip: 'Water near the coast takes the shallow colour, keeping its waves' },
            { key: 'shallowWidth', label: 'Width', min: 2, max: 30, unit: 'px', tip: 'How far out the shallow colour reaches' },
            { key: 'sparkle', label: 'Sun glints', min: 0, max: 1, step: 0.01, pct: true, tip: 'Tiny bright specks of sunlight on the water' },
        ],
    },
    {
        title: '3D bank', rows: [
            { key: 'bank', label: 'Height', min: 0, max: 1, step: 0.01, pct: true, tip: 'The land rises from the water: light on the side facing the light, shadow on the other side' },
            { key: 'bankWidth', label: 'Slope width', min: 2, max: 16, unit: 'px', tip: 'Wider = a soft gentle bank, smaller = a sharp step' },
            { key: 'lightAngle', label: 'Light from', min: 0, max: 359, unit: '°', tip: 'Where the light comes from. 315 = top left, like the game' },
        ],
    },
];

export const ShoreStyleBox: React.FC<{ style: ShoreStyle; onChange: (s: ShoreStyle) => void; hasShoreSand: boolean }> = ({ style, onChange, hasShoreSand }) => {
    const [open, setOpen] = React.useState<string | null>('Beach');
    const set = (patch: Partial<ShoreStyle>) => onChange({ ...style, ...patch });
    return (
        <div className="rounded-md bg-sky-900/20 border border-sky-500/20 p-1.5 space-y-1">
            <div className="flex items-center gap-2">
                <div className="text-[10px] font-bold text-sky-200 flex-1">Shores and water</div>
                <select
                    value=""
                    onChange={e => { if (e.target.value) onChange(presetStyle(e.target.value)); }}
                    className="bg-black/40 border border-white/10 rounded px-1 py-0.5 text-[10px] text-white"
                    title="Start from a ready look, then change any slider"
                >
                    <option value="">Presets...</option>
                    {SHORE_PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
                <button onClick={() => onChange({ ...DEFAULT_SHORE_STYLE })} className="text-[9px] text-white/40 hover:text-white" title="Back to the standard look">Reset</button>
            </div>
            <p className="text-[9px] text-white/40">Everything follows each shore tile's own shore line, like Theater Forge. Press Paint again to see changes.</p>
            {GROUPS.map(g => (
                <div key={g.title} className="rounded bg-black/20">
                    <button onClick={() => setOpen(open === g.title ? null : g.title)} className="w-full flex items-center justify-between px-1.5 py-1 text-[10px] text-white/80">
                        <span>{g.title}</span><span className="text-white/30">{open === g.title ? '−' : '+'}</span>
                    </button>
                    {open === g.title && (
                        <div className="px-1.5 pb-1.5 space-y-1">
                            {g.rows.map(r => {
                                const v = style[r.key] as number;
                                return (
                                    <label key={r.key} className="flex items-center gap-2 text-[10px] text-white/60" title={r.tip}>
                                        <span className="w-20">{r.label}</span>
                                        <input type="range" min={r.min} max={r.max} step={r.step ?? 1} value={v}
                                            onChange={e => set({ [r.key]: Number(e.target.value) } as Partial<ShoreStyle>)} className="flex-1" />
                                        <span className="w-9 text-right tabular-nums">{r.pct ? Math.round(v * 100) : v}{r.unit || ''}</span>
                                    </label>
                                );
                            })}
                            {g.color && (
                                <label className="flex items-center gap-2 text-[10px] text-white/60">
                                    <span className="w-20">{g.color.label}</span>
                                    <input type="color" value={style[g.color.key]} onChange={e => set({ [g.color!.key]: e.target.value } as Partial<ShoreStyle>)} className="h-5 w-10 bg-transparent" />
                                </label>
                            )}
                            {g.title === 'Beach' && !hasShoreSand && style.beachWidth > 0 && (
                                <p className="text-[9px] text-amber-300/80">Pick a Shore sand material to get the beach band.</p>
                            )}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
};
