import React from 'react';
import { LucideRotateCcw, LucideRotateCw, LucideLayoutGrid, LucideLayers, LucideBox, LucideSyringe, LucideHelpCircle, LucideFolderOpen, LucideAppWindow, LucideUndo2 } from 'lucide-react';
import { useUi, setWorkspace, setLayout, resetWindows, WORKSPACES, TOP_BAR_H, type Workspace } from '../utils/uiLayout';

const WS_ICON: Record<Workspace, React.ReactNode> = {
    tiles: <LucideLayoutGrid className="w-4 h-4" />,
    layers: <LucideLayers className="w-4 h-4" />,
    theater: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7l9-4 9 4-9 4-9-4zm0 5l9 4 9-4M3 17l9 4 9-4" /></svg>,
    '3d': <LucideBox className="w-4 h-4" />,
    inject: <LucideSyringe className="w-4 h-4" />,
};
const WS_TONE: Record<Workspace, string> = { tiles: 'amber', layers: 'cyan', theater: 'sky', '3d': 'purple', inject: 'emerald' };

const SHORTCUTS: [string, string][] = [
    ['Ctrl+Z / Ctrl+Y', 'Undo / redo'],
    ['Arrow keys', 'Move the selected tiles'],
    ['Delete or X', 'Remove the selected tiles'],
    ['Mouse wheel', 'Zoom at the mouse'],
    ['Middle mouse or Space + drag', 'Move the view'],
    ['Double click a window title', 'Fold or unfold the window'],
];

interface Props {
    version: string;
    onUndo: () => void; onRedo: () => void; canUndo: boolean; canRedo: boolean;
    fileBarOpen: boolean; onToggleFileBar: () => void;
}

export const TopBar: React.FC<Props> = ({ version, onUndo, onRedo, canUndo, canRedo, fileBarOpen, onToggleFileBar }) => {
    const ui = useUi();
    const [help, setHelp] = React.useState(false);
    return (
        <div className="fixed top-0 left-0 right-0 z-[600] flex items-center gap-2 px-3 bg-[#0f141a]/97 border-b border-slate-700/60 shadow-lg" style={{ height: TOP_BAR_H }}>
            <img src="https://raw.githubusercontent.com/HollandTS/retro_building_generator/refs/heads/main/logo/sugarkane_logo.png" alt="" className="h-5 w-auto" />
            <span className="text-[11px] font-black uppercase text-cyan-400 tracking-tight whitespace-nowrap">Nectar Injector</span>
            <span className="text-[9px] text-slate-500 mr-2">{version}</span>
            <button onClick={onToggleFileBar} title="Files: import, save and load templates, grid, transparency colour, export" className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${fileBarOpen ? 'bg-white/10 text-white border-white/20' : 'text-slate-300 border-transparent hover:bg-white/5'}`}>
                <LucideFolderOpen className="w-4 h-4" /> File
            </button>
            <button onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" className="p-1.5 rounded-lg text-slate-300 hover:bg-white/5 disabled:opacity-30"><LucideRotateCcw className="w-4 h-4" /></button>
            <button onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Y)" className="p-1.5 rounded-lg text-slate-300 hover:bg-white/5 disabled:opacity-30"><LucideRotateCw className="w-4 h-4" /></button>
            <div className="w-px h-6 bg-slate-700/60 mx-1" />
            <div className="flex items-center gap-1">
                {WORKSPACES.map(w => {
                    const on = ui.workspace === w.id;
                    const t = WS_TONE[w.id];
                    return (
                        <button key={w.id} onClick={() => setWorkspace(w.id)} title={w.tip}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-bold border transition-colors ${on ? `bg-${t}-500/20 text-${t}-200 border-${t}-500/50` : 'text-slate-400 border-transparent hover:text-white hover:bg-white/5'}`}>
                            {WS_ICON[w.id]}{w.label}
                        </button>
                    );
                })}
            </div>
            <div className="flex-1" />
            <button onClick={resetWindows} title="Put every window back in its place" className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-slate-300 hover:bg-white/5"><LucideAppWindow className="w-4 h-4" /> Reset windows</button>
            <button onClick={() => setLayout('classic')} title="Go back to the old layout (you can switch back any time)" className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-slate-300 hover:bg-white/5"><LucideUndo2 className="w-4 h-4" /> Classic layout</button>
            <div className="relative">
                <button onClick={() => setHelp(!help)} title="Help and shortcuts" className={`p-1.5 rounded-lg ${help ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5'}`}><LucideHelpCircle className="w-4 h-4" /></button>
                {help && (
                    <div className="absolute right-0 mt-2 w-72 bg-[#161b22] border border-slate-700 rounded-xl shadow-2xl p-3 space-y-2 text-[11px] text-slate-300">
                        <div className="font-bold text-white">How it works</div>
                        <p className="text-slate-400 leading-snug">Pick a workspace at the top. Each one opens its own window and tools. Drag a window by its title, double click the title to fold it, and use Reset windows if one gets lost.</p>
                        <div className="font-bold text-white pt-1">Shortcuts</div>
                        {SHORTCUTS.map(([k, v]) => (
                            <div key={k} className="flex justify-between gap-2"><span className="text-cyan-300">{k}</span><span className="text-right text-slate-400">{v}</span></div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

/** Small button shown in the classic layout to try the new one. */
export const TryModernButton: React.FC = () => (
    <button onClick={() => setLayout('modern')} title="Switch to the new layout with workspaces"
        className="fixed bottom-4 right-4 z-[600] px-3 py-1.5 rounded-lg bg-cyan-700/80 hover:bg-cyan-600 text-white text-[11px] font-bold shadow-lg">
        New layout
    </button>
);
