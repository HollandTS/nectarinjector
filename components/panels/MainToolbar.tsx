
import React, { useState, useRef } from 'react';
import { ToolbarButton } from '../ui/ToolbarButton';
import { LatsMenu } from './LatsMenu';

const SHOW_LATS_MENU = false;
import { LatOption } from '../../services/latsService';
import { LucideBrush, LucideGrid, LucideLock, LucideUnlock, LucideArrowUpDown, LucideSparkles, LucideLayers, LucideImagePlus, LucideZap, LucideBox, LucideEye, LucideEyeOff, LucideMagnet, LucideLayoutGrid, LucidePalette, LucideMove, LucideSyringe, LucideAppWindow, LucideScanLine, LucidePuzzle, LucidePaintBucket } from 'lucide-react';
import { useUi, TOP_BAR_H, MODERN_LEFT } from '../../utils/uiLayout';

export type ActiveControlType = '3d' | 'layers' | 'tiles';

interface MainToolbarProps {
    tilePresets?: { id: string; label: string; matched: number; total: number }[];
    isRecolorOpen?: boolean;
    onToggleRecolor?: () => void;
    onApplyTilePreset?: (id: any) => void;
    onFlip: (axis: 'h' | 'v') => void;
    handleNudge: (dx: number, dy: number) => void;
    onPackIsometric: () => void;
    onColorPack: () => void;
    setShowTextureInjection: (v: boolean) => void;
    showTextureInjection: boolean;
    customGrid: { width: number; height: number };
    onApplyCustomGrid: () => void;
    onGenerateTexture: (prompt: string, isFourInOne: boolean) => void;
    onLoadTexture: (src: string) => void;
    onLoadOverlay: (src: string) => void;
    isThreeDMode: boolean;
    setIsThreeDMode: (v: boolean) => void;
    showThreeDObjects: boolean;
    setShowThreeDObjects: (v: boolean) => void;
    isSnapEnabled: boolean;
    setIsSnapEnabled: (v: boolean) => void;
    onOpenStampTool: () => void;
    isStampToolOpen: boolean;
    previewMaskId: string | null;
    setPreviewMaskId: (id: string | null) => void;
    activeOverlayId: string | null;
    onOpenDepthToImage: () => void;
    selectedImageCount: number;
    showLayers: boolean;
    setShowLayers: (v: boolean) => void;
    showIsotilesWindow: boolean;
    setShowIsotilesWindow: (v: boolean) => void;
    showSceneOrganizer?: boolean;
    setShowSceneOrganizer?: (v: boolean) => void;
    showSeamlessMaker?: boolean;
    setShowSeamlessMaker?: (v: boolean) => void;
    activeControlType: ActiveControlType;
    setActiveControlType: (v: ActiveControlType) => void;
    isControlIsolated: boolean;
    setIsControlIsolated: (v: boolean) => void;
    onSelectLatOption?: (option: LatOption) => void;
    isLatLoading?: boolean;
    isHandBrushOpen?: boolean;
    onToggleHandBrush?: () => void;
    showTheater?: boolean;
    onToggleTheater?: () => void;
}

export const MainToolbar: React.FC<MainToolbarProps> = ({
    tilePresets = [], onApplyTilePreset, isRecolorOpen = false, onToggleRecolor, onFlip, handleNudge, onPackIsometric, onColorPack, setShowTextureInjection, showTextureInjection, onGenerateTexture, onLoadTexture, onLoadOverlay, isThreeDMode, setIsThreeDMode, showThreeDObjects, setShowThreeDObjects, isSnapEnabled, setIsSnapEnabled, onOpenStampTool, isStampToolOpen, previewMaskId, setPreviewMaskId, activeOverlayId, onOpenDepthToImage, selectedImageCount, showLayers, setShowLayers, showIsotilesWindow, setShowIsotilesWindow, showSceneOrganizer = false, setShowSceneOrganizer, showSeamlessMaker = false, setShowSeamlessMaker, activeControlType, setActiveControlType, isControlIsolated, setIsControlIsolated, onSelectLatOption, isLatLoading, isHandBrushOpen = false, onToggleHandBrush, showTheater = false, onToggleTheater
}) => {
    const [isAiGenOpen, setIsAiGenOpen] = useState(false);
    const [texPrompt, setTexPrompt] = useState('mossy stone');
    const [isFourInOne, setIsFourInOne] = useState(false);
    
    const texInputRef = useRef<HTMLInputElement>(null);
    const overlayInputRef = useRef<HTMLInputElement>(null);

    const handleTexFile = (f: File) => {
        const r = new FileReader();
        r.onload = (e) => onLoadTexture(e.target?.result as string);
        r.readAsDataURL(f);
    };

    const handleOverlayFile = (f: File) => {
        const r = new FileReader();
        r.onload = (e) => onLoadOverlay(e.target?.result as string);
        r.readAsDataURL(f);
    };

    const handleClickThreeDMode = () => {
        const next = !isThreeDMode;
        setIsThreeDMode(next);
        if (next) {
            setActiveControlType('3d');
        }
    };

    const handleClickLayersMode = () => {
        const next = !showLayers;
        setShowLayers(next);
        setActiveControlType('layers');
        if (isThreeDMode && isControlIsolated) {
            setIsThreeDMode(false);
        }
    };

    const handleClickTilesMode = () => {
        const next = !showIsotilesWindow;
        setShowIsotilesWindow(next);
        setActiveControlType('tiles');
        if (isThreeDMode && isControlIsolated) {
            setIsThreeDMode(false);
        }
    };

    const ui = useUi();
    const [presetsOpen, setPresetsOpen] = useState(false);
    if (ui.layout === 'modern') {
        const ws = ui.workspace;
        const Btn: React.FC<{ onClick: () => void; title: string; label: string; icon: React.ReactNode; active?: boolean; tone?: string; disabled?: boolean }> = ({ onClick, title, label, icon, active, tone = 'cyan', disabled }) => (
            <button
                onClick={onClick} title={title} disabled={disabled}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors disabled:opacity-40 ${active ? `bg-${tone}-500/25 text-${tone}-200 border-${tone}-500/50` : 'bg-white/[0.03] text-slate-300 border-white/5 hover:bg-white/10 hover:text-white'}`}
            >
                {icon}<span>{label}</span>
            </button>
        );
        const Sep = () => <div className="w-px h-6 bg-slate-700/60 mx-1" />;
        const ic = 'w-4 h-4';
        const moveWhat = ws === '3d' ? '3D objects' : ws === 'layers' ? 'layers' : 'tiles';
        return (
            <div className="fixed z-[500] flex items-center gap-1.5 px-2 py-1.5 bg-[#161b22]/97 border border-slate-700/60 rounded-xl shadow-xl overflow-x-auto"
                style={{ top: TOP_BAR_H + 4, left: MODERN_LEFT, right: 12, maxWidth: 'calc(100vw - 96px)' }}>
                {ws === 'tiles' && (<>
                    <Btn onClick={() => setShowIsotilesWindow(!showIsotilesWindow)} title="Show or hide the Isotiles window" label="Isotiles window" icon={<LucideAppWindow className={ic} />} active={showIsotilesWindow} tone="amber" />
                    {onApplyTilePreset && (
                        <div className="relative">
                            <Btn onClick={() => setPresetsOpen(!presetsOpen)} title="Arrange tiles like a module's puzzle, matched by file name (works for tiles of any theater)" label={`Presets${tilePresets.some(p => p.matched > 0) ? ` (${tilePresets.filter(p => p.matched > 0).length})` : ''}`} icon={<LucidePuzzle className={ic} />} active={presetsOpen} tone="sky" />
                            {presetsOpen && (
                                <div className="fixed mt-2 w-72 bg-[#161b22] border border-slate-700 rounded-xl shadow-2xl p-2 space-y-1 z-[600]">
                                    <div className="text-[11px] font-bold text-white px-1">Puzzle presets</div>
                                    <p className="text-[10px] text-slate-400 px-1 leading-snug">Arranges your tiles the way the Theater modules do, by file name (cliff01.sno fits like cliff01.tem). Uses the selected tiles if you selected some, otherwise every tile that fits.</p>
                                    {tilePresets.map(p => (
                                        <button key={p.id} disabled={p.matched === 0}
                                            onClick={() => { onApplyTilePreset(p.id); setPresetsOpen(false); }}
                                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-[11px] text-left bg-white/[0.03] hover:bg-sky-500/20 disabled:opacity-35 disabled:hover:bg-transparent">
                                            <span className="text-slate-200">{p.label}</span>
                                            <span className={p.matched > 0 ? 'text-sky-300' : 'text-slate-500'}>{p.matched > 0 ? `${p.matched} of ${p.total} files here` : 'none here'}</span>
                                        </button>
                                    ))}
                                    {tilePresets.length === 0 && <p className="text-[10px] text-slate-500 px-1">Loading the puzzles...</p>}
                                </div>
                            )}
                        </div>
                    )}
                    <Sep />
                    <div className="flex items-center gap-0.5" title="Move the selected tiles one step (or use the arrow keys)">
                        <LucideMove className="w-4 h-4 text-slate-500 mr-1" />
                        {([[0, -1, 'M5 15l7-7 7 7'], [0, 1, 'M19 9l-7 7-7-7'], [-1, 0, 'M15 19l-7-7 7-7'], [1, 0, 'M9 5l7 7-7 7']] as const).map(([dx, dy, d]) => (
                            <button key={d} onClick={() => handleNudge(dx, dy)} className="p-1 rounded hover:bg-white/10 text-slate-300"><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d={d} strokeWidth="3" /></svg></button>
                        ))}
                    </div>
                    {onToggleRecolor && <Btn onClick={onToggleRecolor} title="Change the colours of the selected tiles: filters, palette preview and colours from a layer or other tiles" label="Recolor" icon={<LucidePalette className={ic} />} active={isRecolorOpen} tone="amber" />}
                    <Btn onClick={onPackIsometric} title="Pack the tiles together on the grid" label="Iso pack" icon={<LucideLayoutGrid className={ic} />} />
                    <Btn onClick={onColorPack} title="Pack the tiles by colour" label="Colour pack" icon={<LucidePaintBucket className={ic} />} />
                    {setShowSeamlessMaker && <Btn onClick={() => setShowSeamlessMaker(!showSeamlessMaker)} title="Make the selected isotiles seamless" label="Seamless" icon={<LucideSparkles className={ic} />} active={showSeamlessMaker} tone="emerald" />}
                    {onToggleHandBrush && <Btn onClick={onToggleHandBrush} title="Paint on tiles by hand" label="Hand brush" icon={<LucideBrush className={ic} />} active={isHandBrushOpen} tone="amber" />}
                    <Btn onClick={onOpenDepthToImage} title="Make an overlay from the selected tiles' depth (select tiles first)" label={`Depth to image${selectedImageCount > 0 ? ` (${selectedImageCount})` : ''}`} icon={<LucideScanLine className={ic} />} disabled={selectedImageCount === 0} />
                </>)}
                {ws === 'layers' && (<>
                    <Btn onClick={() => setShowLayers(!showLayers)} title="Show or hide the Layers window" label="Layers window" icon={<LucideLayers className={ic} />} active={showLayers} />
                    <Sep />
                    <input type="file" ref={texInputRef} onChange={e => e.currentTarget.files?.[0] && handleTexFile(e.currentTarget.files[0])} className="hidden" accept="image/*" />
                    <Btn onClick={() => texInputRef.current?.click()} title="Add a picture as a repeating texture layer" label="Add tiling layer" icon={<LucideImagePlus className={ic} />} />
                    <input type="file" ref={overlayInputRef} onChange={e => e.currentTarget.files?.[0] && handleOverlayFile(e.currentTarget.files[0])} className="hidden" accept="image/*" />
                    <Btn onClick={() => overlayInputRef.current?.click()} title="Add a picture as one overlay layer" label="Add overlay" icon={<LucideImagePlus className={ic} />} />
                    <div className="relative">
                        <Btn onClick={() => setIsAiGenOpen(!isAiGenOpen)} title="Make a texture with AI (needs your own key)" label="AI texture" icon={<LucideZap className={ic} />} active={isAiGenOpen} />
                        {isAiGenOpen && (
                            <div className="fixed mt-2 bg-[#161b22] border border-slate-700 p-3 rounded-2xl shadow-2xl w-64 flex flex-col space-y-2 z-[600]">
                                <textarea value={texPrompt} onChange={(e) => setTexPrompt(e.target.value)} placeholder="Describe the texture..." className="w-full bg-black/40 border border-slate-700 rounded-lg px-2 py-1.5 text-[10px] text-white focus:outline-none" rows={2} />
                                <div className="flex items-center space-x-2">
                                    <button onClick={() => { onGenerateTexture(isFourInOne ? `A 2x2 grid containing 4 different variations of ${texPrompt}` : texPrompt, isFourInOne); setIsAiGenOpen(false); }} className="flex-grow bg-cyan-600 hover:bg-cyan-500 py-1.5 rounded-lg text-white font-bold text-[10px]">Generate</button>
                                    <label className="flex items-center space-x-1 cursor-pointer"><input type="checkbox" checked={isFourInOne} onChange={e => setIsFourInOne(e.target.checked)} className="w-3 h-3" /><span className="text-[9px] text-slate-400">2x2</span></label>
                                </div>
                            </div>
                        )}
                    </div>
                    <Btn onClick={() => { if (previewMaskId === activeOverlayId) setPreviewMaskId(null); else if (activeOverlayId) setPreviewMaskId(activeOverlayId); }} title="Preview the selected layer's mask" label="Preview mask" icon={<LucideEye className={ic} />} active={!!previewMaskId && previewMaskId === activeOverlayId} disabled={!activeOverlayId} />
                    {onToggleHandBrush && <Btn onClick={onToggleHandBrush} title="Paint by hand" label="Hand brush" icon={<LucideBrush className={ic} />} active={isHandBrushOpen} tone="amber" />}
                </>)}
                {ws === 'theater' && (<>
                    {onToggleTheater && <Btn onClick={onToggleTheater} title="Show or hide the Theater window" label="Theater window" icon={<LucideAppWindow className={ic} />} active={showTheater} tone="sky" />}
                    <span className="text-[10px] text-slate-500 px-2 whitespace-nowrap">1 Place modules · 2 Pick materials · 3 Paint · 4 Check the map preview · 5 Export</span>
                </>)}
                {ws === '3d' && (<>
                    <Btn onClick={() => setShowThreeDObjects(!showThreeDObjects)} title="Show or hide 3D objects on the canvas" label={showThreeDObjects ? '3D objects shown' : '3D objects hidden'} icon={showThreeDObjects ? <LucideEye className={ic} /> : <LucideEyeOff className={ic} />} active={showThreeDObjects} tone="purple" />
                </>)}
                {ws === 'inject' && (<>
                    <Btn onClick={() => setShowTextureInjection(!showTextureInjection)} title="Show or hide the Texture injection window" label="Injection window" icon={<LucideSyringe className={ic} />} active={showTextureInjection} tone="emerald" />
                    <Btn onClick={() => { if (previewMaskId === activeOverlayId) setPreviewMaskId(null); else if (activeOverlayId) setPreviewMaskId(activeOverlayId); }} title="Preview the injection on the tiles" label="Preview" icon={<LucideEye className={ic} />} active={!!previewMaskId && previewMaskId === activeOverlayId} disabled={!activeOverlayId} />
                </>)}
                <div className="flex-1" />
                {setShowSceneOrganizer && <Btn onClick={() => setShowSceneOrganizer(!showSceneOrganizer)} title="What is drawn on top: tiles, 3D objects and layers" label="Order" icon={<LucideArrowUpDown className={ic} />} active={showSceneOrganizer} tone="teal" />}
                {ws !== '3d' && <Btn onClick={() => setShowThreeDObjects(!showThreeDObjects)} title={showThreeDObjects ? 'Hide 3D objects' : 'Show 3D objects'} label="3D" icon={showThreeDObjects ? <LucideBox className={ic} /> : <LucideEyeOff className={ic} />} active={showThreeDObjects} tone="purple" />}
                <Btn onClick={() => setIsSnapEnabled(!isSnapEnabled)} title={isSnapEnabled ? 'Snap to the grid is on' : 'Snap to the grid is off'} label={isSnapEnabled ? 'Snap on' : 'Snap off'} icon={<LucideMagnet className={ic} />} active={isSnapEnabled} tone="orange" />
                <Btn onClick={() => setIsControlIsolated(!isControlIsolated)} title={`When on, mouse drags move only ${moveWhat}`} label={`Move only ${moveWhat}`} icon={isControlIsolated ? <LucideLock className={ic} /> : <LucideUnlock className={ic} />} active={isControlIsolated} tone="rose" />
            </div>
        );
    }

    return (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 bg-[#161b22]/95 backdrop-blur-lg border border-slate-700/60 p-2 px-4 rounded-full shadow-2xl flex items-center space-x-3 z-[500] transition-all">
            {/* Nudge Navigation Controls */}
            <div className="flex items-center space-x-1">
                <ToolbarButton onClick={() => handleNudge(0, -1)} title="Up"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M5 15l7-7 7 7" strokeWidth="3"/></svg></ToolbarButton>
                <ToolbarButton onClick={() => handleNudge(0, 1)} title="Down"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M19 9l-7 7-7-7" strokeWidth="3"/></svg></ToolbarButton>
                <ToolbarButton onClick={() => handleNudge(-1, 0)} title="Left"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 19l-7-7 7-7" strokeWidth="3"/></svg></ToolbarButton>
                <ToolbarButton onClick={() => handleNudge(1, 0)} title="Right"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" strokeWidth="3"/></svg></ToolbarButton>
            </div>
            
            <div className="w-[1px] h-6 bg-slate-700/50"></div>
            
            {/* MAJOR MODES & WINDOWS SECTION */}
            <div className="flex items-center space-x-1 bg-slate-900/80 p-1 rounded-full border border-slate-700/60 shadow-inner">
                <ToolbarButton 
                    onClick={() => setShowTextureInjection(!showTextureInjection)} 
                    title="Texture Injection" 
                    className={`px-2 py-1 flex items-center ${
                        showTextureInjection 
                            ? 'bg-emerald-500/25 text-emerald-300 border-emerald-500/60 shadow-md' 
                            : 'text-slate-300 hover:text-white'
                    }`}
                >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path d="M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z" strokeWidth="2"/>
                        <path d="M8 8h8v8H8z" strokeWidth="2"/>
                    </svg>
                </ToolbarButton>

                <ToolbarButton 
                    onClick={handleClickThreeDMode} 
                    title={`3D Mode${isControlIsolated && activeControlType === '3d' ? ' (Isolated Control)' : ''}`} 
                    className={`px-2 py-1 flex items-center relative ${
                        isThreeDMode || (isControlIsolated && activeControlType === '3d')
                            ? 'bg-purple-500/25 text-purple-300 border-purple-500/60 shadow-md' 
                            : 'text-slate-300 hover:text-white'
                    }`}
                >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" strokeWidth="2"/>
                        <path d="M3.27 6.96L12 12.01l8.73-5.05" strokeWidth="2"/>
                        <path d="M12 22.08V12" strokeWidth="2"/>
                    </svg>
                    {activeControlType === '3d' && (
                        <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-purple-400" />
                    )}
                </ToolbarButton>

                <ToolbarButton 
                    onClick={handleClickLayersMode} 
                    title={`${showLayers ? "Hide Layers Window" : "Show Layers Window"} · Control Layers${isControlIsolated && activeControlType === 'layers' ? ' (Isolated)' : ''}`} 
                    className={`px-2 py-1 flex items-center relative ${
                        showLayers || (isControlIsolated && activeControlType === 'layers')
                            ? 'bg-cyan-500/25 text-cyan-300 border-cyan-500/60 shadow-md' 
                            : 'text-slate-400 hover:text-white'
                    }`}
                >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 v2M7 7h10" />
                    </svg>
                    {activeControlType === 'layers' && (
                        <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    )}
                </ToolbarButton>

                <ToolbarButton 
                    onClick={handleClickTilesMode} 
                    title={`${showIsotilesWindow ? "Hide Isotiles Window" : "Show Isotiles Window"} · Tile Mode${isControlIsolated && activeControlType === 'tiles' ? ' (Isolated)' : ''}`} 
                    className={`px-2 py-1 flex items-center relative ${
                        showIsotilesWindow || (isControlIsolated && activeControlType === 'tiles')
                            ? 'bg-amber-500/25 text-amber-300 border-amber-500/60 shadow-md' 
                            : 'text-slate-400 hover:text-white'
                    }`}
                >
                    <LucideGrid className="w-5 h-5" />
                    {activeControlType === 'tiles' && (
                        <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-amber-400" />
                    )}
                </ToolbarButton>

                {/* Control Isolation Toggle */}
                <ToolbarButton 
                    onClick={() => setIsControlIsolated(!isControlIsolated)} 
                    title={
                        isControlIsolated 
                            ? `Isolate Mode Control: ON (Only moving ${activeControlType === '3d' ? '3D Objects' : activeControlType === 'layers' ? 'Layers' : 'Isotiles'})` 
                            : 'Isolate Mode Control: OFF (Click to isolate moving only the active mode type)'
                    } 
                    className={`px-2 py-1 flex items-center ${
                        isControlIsolated 
                            ? 'bg-rose-500/25 text-rose-300 border-rose-500/60 shadow-md' 
                            : 'text-slate-500 hover:text-slate-200'
                    }`}
                >
                    {isControlIsolated ? (
                        <LucideLock className="w-4 h-4" />
                    ) : (
                        <LucideUnlock className="w-4 h-4" />
                    )}
                </ToolbarButton>

                {/* Scene Order Organizer Button */}
                {setShowSceneOrganizer && (
                    <ToolbarButton
                        onClick={() => setShowSceneOrganizer(!showSceneOrganizer)}
                        title="Scene Order Organizer (Control stacking order of Tiles, 3D Objects & Layers)"
                        className={`px-2 py-1 flex items-center gap-1 ${
                            showSceneOrganizer
                                ? 'bg-teal-500/25 text-teal-300 border-teal-500/60 shadow-md'
                                : 'text-slate-400 hover:text-white'
                        }`}
                    >
                        <LucideArrowUpDown className="w-4 h-4" />
                        <span className="text-[8px] font-black uppercase tracking-wider">Order</span>
                    </ToolbarButton>
                )}
            </div>

            <div className="w-[1px] h-6 bg-slate-700/50"></div>

            {/* DEDICATED HAND TOOLS SPACE */}
            <div className="flex items-center space-x-1.5 bg-slate-900/80 px-2.5 py-1 rounded-full border border-amber-500/30 shadow-inner">
                <span className="text-[8px] font-black uppercase tracking-widest text-amber-400/80 select-none pl-0.5">
                    Hand
                </span>
                {onToggleHandBrush && (
                    <ToolbarButton 
                        onClick={onToggleHandBrush} 
                        title={isHandBrushOpen ? "Close Hand Brush" : "Hand Brush"} 
                        className={`px-2 py-1 flex items-center ${
                            isHandBrushOpen 
                                ? 'bg-amber-500/25 text-amber-300 border-amber-500/60 shadow-md' 
                                : 'text-slate-300 hover:text-white'
                        }`}
                    >
                        <LucideBrush className="w-4 h-4" />
                    </ToolbarButton>
                )}
            </div>

            <div className="w-[1px] h-6 bg-slate-700/50"></div>

            {/* Utility & Overlay Tools */}
            <div className="flex items-center space-x-1">
                <ToolbarButton onClick={onPackIsometric} title="Iso Pack">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 4v16m8-8H4" strokeWidth="2.5"/></svg>
                </ToolbarButton>
                <ToolbarButton onClick={onColorPack} title="Color Pack">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" strokeWidth="2"/></svg>
                </ToolbarButton>
                {setShowSeamlessMaker && (
                    <ToolbarButton
                        onClick={() => setShowSeamlessMaker(!showSeamlessMaker)}
                        title="Seamless Maker (Make Selected Isotiles Seamless & Remove Tessellation)"
                        className={`px-2 py-1 flex items-center gap-1 ${
                            showSeamlessMaker
                                ? 'bg-emerald-500/25 text-emerald-300 border-emerald-500/60 shadow-md'
                                : 'text-emerald-400/90 hover:text-white'
                        }`}
                    >
                        <LucideSparkles className="w-4 h-4" />
                        <span className="text-[8px] font-black uppercase tracking-wider">Seamless</span>
                    </ToolbarButton>
                )}
                <ToolbarButton onClick={() => setShowThreeDObjects(!showThreeDObjects)} title={showThreeDObjects ? "Hide 3D Objects" : "Show 3D Objects"} className={showThreeDObjects ? 'text-purple-400' : 'text-slate-500 opacity-50'}>
                    {showThreeDObjects ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                    ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" /></svg>
                    )}
                </ToolbarButton>
                <ToolbarButton onClick={() => setIsSnapEnabled(!isSnapEnabled)} title={isSnapEnabled ? "Snap Enabled" : "No Snap"} className={!isSnapEnabled ? 'bg-orange-500/20 text-orange-400 border-orange-500/50' : ''}>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 10l5 5m0-5l-5 5M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                </ToolbarButton>
                {/* LATs menu hidden for now (Tom, Dec 22): the Theater panel replaces it. Set SHOW_LATS_MENU to bring it back. */}
                {SHOW_LATS_MENU && onSelectLatOption && (
                    <LatsMenu onSelectOption={onSelectLatOption} isLoading={isLatLoading} />
                )}
                {onToggleTheater && (
                    <ToolbarButton
                        onClick={onToggleTheater}
                        title="Theater: every TS temperate tile set by module, and your materials"
                        className={`px-2 py-1 flex items-center gap-1 ${
                            showTheater
                                ? 'bg-sky-500/25 text-sky-300 border-sky-500/60 shadow-md'
                                : 'text-sky-400/90 hover:text-white'
                        }`}
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7l9-4 9 4-9 4-9-4zm0 5l9 4 9-4M3 17l9 4 9-4" /></svg>
                        <span className="text-[8px] font-black uppercase tracking-wider">Theater</span>
                    </ToolbarButton>
                )}
                
                <div className="w-[1px] h-6 bg-slate-700/50"></div>

                <button 
                    onClick={() => {
                        if (previewMaskId === activeOverlayId) setPreviewMaskId(null);
                        else if (activeOverlayId) setPreviewMaskId(activeOverlayId);
                    }}
                    className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 border ${previewMaskId && previewMaskId === activeOverlayId ? 'bg-cyan-500 border-cyan-400 text-white shadow-lg shadow-cyan-900/20' : 'bg-white/5 border-white/10 text-white/40 hover:text-white'}`}
                >
                    Preview
                </button>
            </div>

            <div className="w-[1px] h-6 bg-slate-700/50"></div>

            {/* Integrated Layer Lab Features */}
            <div className="flex items-center space-x-2 relative">
                <div className="flex items-center space-x-1">
                    <ToolbarButton 
                        onClick={() => setIsAiGenOpen(!isAiGenOpen)} 
                        title="AI Texture Generation"
                        className={isAiGenOpen ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/50' : ''}
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M13 10V3L4 14h7v7l9-11h-7z" strokeWidth="2"/></svg>
                    </ToolbarButton>

                    <ToolbarButton 
                        onClick={onOpenDepthToImage} 
                        title={`Depth to Image Overlay ${selectedImageCount > 0 ? `(${selectedImageCount} Selected)` : '(Select tiles first)'}`}
                        className={selectedImageCount > 0 ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 hover:bg-cyan-500/30' : 'text-slate-600 opacity-60 hover:text-slate-400'}
                    >
                        <div className="relative">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                            </svg>
                            {selectedImageCount > 0 && (
                                <span className="absolute -top-1 -right-1 bg-cyan-400 text-[#0f1115] font-black text-[7px] w-3 h-3 rounded-full flex items-center justify-center border border-[#161b22]">
                                    {selectedImageCount}
                                </span>
                            )}
                        </div>
                    </ToolbarButton>
                    
                    <input type="file" ref={texInputRef} onChange={e => e.currentTarget.files?.[0] && handleTexFile(e.currentTarget.files[0])} className="hidden" accept="image/*" />
                    <ToolbarButton onClick={() => texInputRef.current?.click()} title="Upload Tiling Layer">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16m-7 6h7" strokeWidth="2.5"/></svg>
                    </ToolbarButton>

                    <input type="file" ref={overlayInputRef} onChange={e => e.currentTarget.files?.[0] && handleOverlayFile(e.currentTarget.files[0])} className="hidden" accept="image/*" />
                    <ToolbarButton onClick={() => overlayInputRef.current?.click()} title="Upload Overlay Layer">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" strokeWidth="2.5"/><path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" strokeWidth="2.5"/></svg>
                    </ToolbarButton>
                </div>

                {isAiGenOpen && (
                    <div className="absolute top-12 left-0 bg-[#161b22] border border-slate-700 p-3 rounded-2xl shadow-2xl w-64 flex flex-col space-y-2 animate-in fade-in slide-in-from-top-2">
                        <textarea 
                            value={texPrompt} 
                            onChange={(e) => setTexPrompt(e.target.value)} 
                            placeholder="AI prompt..." 
                            className="w-full bg-black/40 border border-slate-700 rounded-lg px-2 py-1.5 text-[10px] text-white focus:outline-none" 
                            rows={2} 
                        />
                        <div className="flex items-center space-x-2">
                            <button 
                                onClick={() => {
                                    const finalPrompt = isFourInOne ? `A 2x2 grid containing 4 different variations of ${texPrompt}` : texPrompt;
                                    onGenerateTexture(finalPrompt, isFourInOne);
                                    setIsAiGenOpen(false);
                                }} 
                                className="flex-grow bg-cyan-600 hover:bg-cyan-500 py-1.5 rounded-lg text-white font-bold text-[10px] uppercase tracking-wider transition-all"
                            >
                                Generate
                            </button>
                            <label className="flex items-center space-x-1 cursor-pointer">
                                <input type="checkbox" checked={isFourInOne} onChange={e => setIsFourInOne(e.target.checked)} className="w-3 h-3 accent-cyan-500 rounded border-slate-700" />
                                <span className="text-[8px] font-black uppercase text-slate-500">2x2</span>
                            </label>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
