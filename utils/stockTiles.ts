import type { CanvasImage } from '../types';
import { parseTmpFile, renderTmpToPng, getTmpMinOffsets, isValidWwTmp, loadDefaultPalette, PaletteColor, ParsedTmp } from './westwoodTmpParser';
import { latIndicesForTmp, renderLatMaskSrc } from './latMaskHelper';
import { stockTileUrl, TheaterVariant } from './theaterCatalog';
import { renderPaintMaskSrc } from './paintByNumbers';

const bufferCache = new Map<string, Promise<ArrayBuffer>>();

export function fetchStockTile(file: string): Promise<ArrayBuffer> {
    const key = file.toLowerCase();
    let p = bufferCache.get(key);
    if (!p) {
        p = fetch(stockTileUrl(key)).then(async r => {
            if (!r.ok) throw new Error(`${file}: not found (${r.status})`);
            const buf = await r.arrayBuffer();
            if (!isValidWwTmp(buf)) throw new Error(`${file}: not a TMP file`);
            return buf;
        });
        p.catch(() => bufferCache.delete(key));
        bufferCache.set(key, p);
    }
    // Each caller gets its own copy: tiles edit their buffer on export.
    return p.then(b => b.slice(0));
}

const thumbCache = new Map<string, Promise<string>>();

/** Small picture of a vanilla tile for the Set browser (rendered with the given palette). */
export function stockTileThumb(file: string, palette: PaletteColor[]): Promise<string> {
    const key = file.toLowerCase();
    let p = thumbCache.get(key);
    if (!p) {
        p = fetchStockTile(key).then(buf => renderTmpToPng(parseTmpFile(buf), palette).src);
        p.catch(() => thumbCache.delete(key));
        thumbCache.set(key, p);
    }
    return p;
}

export function clearStockThumbCache() {
    thumbCache.clear();
}

export interface StockLoadResult {
    images: CanvasImage[];
    failed: string[];
}

/**
 * Loads vanilla tiles as "held" canvas tiles (click on the canvas to drop them), laid out in
 * rows with a free cell between tiles. Multi-cell tiles keep their real cell layout.
 */
export async function loadStockTilesAsImages(
    variants: TheaterVariant[],
    palette: PaletteColor[] | null,
    getNextId: () => number,
    rowWidthCells: number = 14
): Promise<StockLoadResult> {
    const pal = palette && palette.length > 0 ? palette : await loadDefaultPalette();
    const failed: string[] = [];
    const loaded = await Promise.all(variants.map(async v => {
        try {
            const buffer = await fetchStockTile(v.file);
            const parsed: ParsedTmp = parseTmpFile(buffer);
            return { v, buffer, parsed };
        } catch (e) {
            failed.push(v.file);
            return null;
        }
    }));

    const images: CanvasImage[] = [];
    let cursorX = 0;
    let cursorY = 0;
    let rowHeight = 1;
    for (const item of loaded) {
        if (!item) continue;
        const { v, buffer, parsed } = item;
        const rendered = renderTmpToPng(parsed, pal);
        const offsets = getTmpMinOffsets(parsed);
        const cols = Math.max(1, offsets.cols || v.cbx || 1);
        const rows = Math.max(1, offsets.rows || v.cby || 1);
        if (cursorX > 0 && cursorX + cols > rowWidthCells) {
            cursorX = 0;
            cursorY += rowHeight + 1;
            rowHeight = 1;
        }
        const latIdx = latIndicesForTmp(parsed, pal);
        const paint = latIdx ? null : await renderPaintMaskSrc(v.file, parsed, pal, fetchStockTile).catch(() => null);
        images.push({
            id: `img-${getNextId()}`,
            src: rendered.src,
            originalSrc: rendered.src,
            name: v.file,
            gridX: cursorX,
            gridY: cursorY,
            offsetX: 0,
            offsetY: 0,
            width: rendered.width,
            height: rendered.height,
            flipH: false,
            flipV: false,
            tmpBuffer: buffer,
            tmpMinX: offsets.minX,
            tmpMinY: offsets.minY,
            tmpCols: offsets.cols,
            tmpRows: offsets.rows,
            tmpCells: offsets.cells,
            isIsotile: true,
            ...(latIdx ? { injectionMaskSrc: renderLatMaskSrc(parsed, pal, latIdx.newIndex, latIdx.baseIndex) } : {}),
            ...(paint ? { injectionMaskSrc: paint.src, paintSlots: paint.slots } : {}),
        });
        cursorX += cols + 1;
        rowHeight = Math.max(rowHeight, rows);
    }
    return { images, failed };
}
