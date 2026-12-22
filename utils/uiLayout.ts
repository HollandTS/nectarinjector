/**
 * Window layout and workspaces. "modern" = one top bar with workspaces and windows that sit in fixed
 * places on the left or right; "classic" = the old layout (the backup, one click away).
 */
import { useSyncExternalStore } from 'react';

export type UiLayout = 'modern' | 'classic';
export type Workspace = 'tiles' | 'layers' | 'theater' | '3d' | 'inject';

export const WORKSPACES: { id: Workspace; label: string; tip: string }[] = [
    { id: 'tiles', label: 'Tiles', tip: 'Your isotiles: import, arrange, heights, seamless and brushes' },
    { id: 'layers', label: 'Layers', tip: 'Texture layers that go over the tiles' },
    { id: 'theater', label: 'Theater', tip: 'Theater Forge style modules, materials, Paint and map preview' },
    { id: '3d', label: '3D', tip: '3D planes, cliffs and objects' },
    { id: 'inject', label: 'Inject', tip: 'Texture injection by colour groups and depth' },
];

const KEY_LAYOUT = 'nectar.ui.layout';
const KEY_WS = 'nectar.ui.workspace';
const KEY_POS = 'nectar.ui.windowPos.v1';

interface State { layout: UiLayout; workspace: Workspace }

function read(): State {
    let layout: UiLayout = 'modern';
    let workspace: Workspace = 'layers';
    try {
        const l = localStorage.getItem(KEY_LAYOUT);
        if (l === 'classic' || l === 'modern') layout = l;
        const w = localStorage.getItem(KEY_WS) as Workspace | null;
        if (w && WORKSPACES.some(x => x.id === w)) workspace = w;
    } catch { /* ignore */ }
    return { layout, workspace };
}

let state: State = read();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export function getUi(): State { return state; }
export function setLayout(layout: UiLayout): void {
    state = { ...state, layout };
    try { localStorage.setItem(KEY_LAYOUT, layout); } catch { /* ignore */ }
    emit();
}
export function setWorkspace(workspace: Workspace): void {
    state = { ...state, workspace };
    try { localStorage.setItem(KEY_WS, workspace); } catch { /* ignore */ }
    emit();
}
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function useUi(): State { return useSyncExternalStore(subscribe, getUi, getUi); }

/** Height of the modern top bar plus the tool row under it (windows open below this). */
export const TOP_BAR_H = 44;
export const TOOL_ROW_H = 44;
export const MODERN_TOP = TOP_BAR_H + TOOL_ROW_H + 8;
export const MODERN_LEFT = 84; // right of the docked file bar

// ---- remembered window places
type PosMap = Record<string, { x: number; y: number; collapsed?: boolean }>;
function readPos(): PosMap {
    try { return JSON.parse(localStorage.getItem(KEY_POS) || '{}'); } catch { return {}; }
}
export function getWindowPos(id: string) { return readPos()[id]; }
export function saveWindowPos(id: string, p: { x: number; y: number; collapsed?: boolean }): void {
    const m = readPos(); m[id] = { ...(m[id] || {}), ...p };
    try { localStorage.setItem(KEY_POS, JSON.stringify(m)); } catch { /* ignore */ }
}
export function resetWindows(): void {
    try { localStorage.removeItem(KEY_POS); } catch { /* ignore */ }
    window.dispatchEvent(new Event('nectar-reset-windows'));
}
