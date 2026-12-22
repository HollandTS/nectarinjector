
import React, { useRef, useEffect } from 'react';
import { useUi, getUi, getWindowPos, saveWindowPos, TOP_BAR_H, MODERN_TOP, MODERN_LEFT } from '../utils/uiLayout';

interface DraggableContainerProps {
    children: React.ReactNode;
    initialPos: { x: number; y: number };
    initialSize?: { width: number; height: number };
    size?: { width: number; height: number };
    className?: string;
    resizable?: boolean;
    minWidth?: number;
    minHeight?: number;
    onResize?: (size: { width: number; height: number }) => void;
    /** New layout: remembers where this window was put (and if it was folded) under this name. */
    windowId?: string;
    /** New layout: where the window sits the first time (left or right side, under the top bar). */
    dock?: 'left' | 'right';
}

const DraggableContainer: React.FC<DraggableContainerProps> = ({ 
    children, initialPos, initialSize = { width: 320, height: 480 }, size: controlledSize, className = '', resizable = false, minWidth = 100, minHeight = 100, onResize, windowId, dock
}) => {
    const ui = useUi();
    const modern = ui.layout === 'modern';
    const containerRef = useRef<HTMLDivElement>(null);
    const size = useRef(controlledSize || initialSize);
    const dockPos = () => {
        if (!dock) return initialPos;
        const w = containerRef.current?.offsetWidth || size.current.width;
        return dock === 'right' ? { x: Math.max(MODERN_LEFT, window.innerWidth - w - 12), y: MODERN_TOP } : { x: MODERN_LEFT, y: MODERN_TOP };
    };
    const clamp = (p: { x: number; y: number }) => {
        const minY = getUi().layout === 'modern' ? TOP_BAR_H + 4 : 0;
        return {
            x: Math.max(-size.current.width + 60, Math.min(window.innerWidth - 60, p.x)),
            y: Math.max(minY, Math.min(window.innerHeight - 40, p.y)),
        };
    };
    const startPos = () => {
        if (getUi().layout !== 'modern') return initialPos;
        const saved = windowId ? getWindowPos(windowId) : undefined;
        if (saved) return clamp(saved);
        return clamp(dockPos());
    };
    const pos = useRef(startPos());
    const collapsed = useRef(false);
    const fullHeight = useRef<string>('');
    const applyPos = () => {
        if (containerRef.current) containerRef.current.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0)`;
    };
    const setCollapsed = (c: boolean) => {
        const el = containerRef.current;
        if (!el) return;
        const handle = el.querySelector('.drag-handle') as HTMLElement | null;
        if (c && handle) {
            if (!collapsed.current) fullHeight.current = el.style.height;
            const h = handle.getBoundingClientRect().bottom - el.getBoundingClientRect().top + 4;
            el.style.height = `${Math.max(28, Math.round(h))}px`;
            el.style.overflow = 'hidden';
            collapsed.current = true;
        } else if (!c && collapsed.current) {
            el.style.height = fullHeight.current || `${size.current.height}px`;
            el.style.overflow = '';
            collapsed.current = false;
        }
    };
    const dragging = useRef(false);
    const resizing = useRef(false);
    const offset = useRef({ x: 0, y: 0 });
    const resizeOffset = useRef({ w: 0, h: 0 });
    const requestRef = useRef<number>(null);

    useEffect(() => {
        if (controlledSize && containerRef.current) {
            size.current = controlledSize;
            containerRef.current.style.width = `${controlledSize.width}px`;
            containerRef.current.style.height = `${controlledSize.height}px`;
        }
    }, [controlledSize]);

    const handleMouseDown = (e: React.MouseEvent) => {
        const target = e.target as HTMLElement;
        const handle = target.closest('.drag-handle');
        const resizeHandle = target.closest('.resize-handle');

        if (resizeHandle && containerRef.current && resizable) {
            resizing.current = true;
            resizeOffset.current = {
                w: e.clientX - size.current.width,
                h: e.clientY - size.current.height
            };

            const updateSize = () => {
                if (!resizing.current || !containerRef.current) return;
                containerRef.current.style.width = `${size.current.width}px`;
                containerRef.current.style.height = `${size.current.height}px`;
                requestRef.current = requestAnimationFrame(updateSize);
            };

            const handleMouseMove = (moveEv: MouseEvent) => {
                if (!resizing.current) return;
                size.current = {
                    width: Math.max(minWidth, moveEv.clientX - resizeOffset.current.w),
                    height: Math.max(minHeight, moveEv.clientY - resizeOffset.current.h)
                };
            };

            const handleMouseUp = () => {
                resizing.current = false;
                if (requestRef.current) cancelAnimationFrame(requestRef.current);
                if (onResize) onResize(size.current);
                window.removeEventListener('mousemove', handleMouseMove);
                window.removeEventListener('mouseup', handleMouseUp);
            };

            requestRef.current = requestAnimationFrame(updateSize);
            window.addEventListener('mousemove', handleMouseMove, { passive: true });
            window.addEventListener('mouseup', handleMouseUp);
            e.stopPropagation();
            return;
        }

        if (handle && containerRef.current) {
            dragging.current = true;
            offset.current = { 
                x: e.clientX - pos.current.x, 
                y: e.clientY - pos.current.y 
            };
            
            const updatePosition = () => {
                if (!dragging.current || !containerRef.current) return;
                containerRef.current.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0)`;
                requestRef.current = requestAnimationFrame(updatePosition);
            };

            const handleMouseMove = (moveEv: MouseEvent) => {
                if (!dragging.current) return;
                const newX = moveEv.clientX - offset.current.x;
                const newY = moveEv.clientY - offset.current.y;
                
                // Constrain to viewport so at least some part is always visible
                const minVisible = 40;
                const maxX = window.innerWidth - minVisible;
                const maxY = window.innerHeight - minVisible;
                const minX = -size.current.width + minVisible;
                const minY = getUi().layout === 'modern' ? TOP_BAR_H + 4 : 0; // keep the window's top bar visible (and below the app's top bar)
                
                pos.current = { 
                    x: Math.max(minX, Math.min(maxX, newX)), 
                    y: Math.max(minY, Math.min(maxY, newY)) 
                };
            };

            const handleMouseUp = () => {
                dragging.current = false;
                if (requestRef.current) cancelAnimationFrame(requestRef.current);
                window.removeEventListener('mousemove', handleMouseMove);
                window.removeEventListener('mouseup', handleMouseUp);
                if (windowId && getUi().layout === 'modern') saveWindowPos(windowId, pos.current);
            };

            requestRef.current = requestAnimationFrame(updatePosition);
            window.addEventListener('mousemove', handleMouseMove, { passive: true });
            window.addEventListener('mouseup', handleMouseUp);
            
            e.stopPropagation();
        }
    };

    useEffect(() => {
        if (containerRef.current) {
            containerRef.current.style.width = `${size.current.width}px`;
            containerRef.current.style.height = `${size.current.height}px`;
            if (getUi().layout === 'modern' && !(windowId && getWindowPos(windowId)) && dock === 'right') pos.current = clamp(dockPos());
            applyPos();
            if (getUi().layout === 'modern' && windowId && getWindowPos(windowId)?.collapsed) setCollapsed(true);
        }
        return () => {
            if (requestRef.current) cancelAnimationFrame(requestRef.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // New layout: "Reset windows" puts every window back in its place; keep windows on the screen.
    useEffect(() => {
        const onReset = () => {
            if (getUi().layout !== 'modern') return;
            setCollapsed(false);
            pos.current = clamp(dockPos());
            applyPos();
        };
        const onWinResize = () => { pos.current = clamp(pos.current); applyPos(); };
        window.addEventListener('nectar-reset-windows', onReset);
        window.addEventListener('resize', onWinResize);
        return () => { window.removeEventListener('nectar-reset-windows', onReset); window.removeEventListener('resize', onWinResize); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Switching layouts moves the window to that layout's place.
    const firstLayout = useRef(true);
    useEffect(() => {
        if (firstLayout.current) { firstLayout.current = false; return; }
        setCollapsed(false);
        pos.current = modern ? startPos() : initialPos;
        applyPos();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [modern]);

    const handleDoubleClick = (e: React.MouseEvent) => {
        if (!modern) return;
        const target = e.target as HTMLElement;
        if (!target.closest('.drag-handle') || target.closest('button, input, select, textarea')) return;
        const c = !collapsed.current;
        setCollapsed(c);
        if (windowId) saveWindowPos(windowId, { ...pos.current, collapsed: c });
    };

    return (
        <div 
            ref={containerRef}
            style={{ 
                position: 'fixed', 
                top: 0,
                left: 0,
                zIndex: 1000, 
                willChange: 'transform, width, height',
                transition: 'none',
                userSelect: 'none',
                display: 'flex',
                flexDirection: 'column'
            }} 
            onMouseDown={handleMouseDown} 
            onDoubleClick={handleDoubleClick}
            className={className}
        >
            {children}
            {resizable && (
                <div className="resize-handle absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-center justify-center group">
                    <div className="w-1.5 h-1.5 border-r-2 border-b-2 border-slate-600 group-hover:border-cyan-400 transition-colors" />
                </div>
            )}
        </div>
    );
};

export default DraggableContainer;
