/**
 * 3D Terrain Builder (Phase 6, first step): one 3D rock-and-ground mesh built from the cell
 * heights of the placed Theater tiles, the way Theater Forge builds its cliffs in Blender.
 *
 * Every cell of a placed tile has its game height (0..14 levels). Cells that no tile covers take
 * the height of the nearest covered cell, so a cliff ring gets a raised plateau inside. Where a
 * high cell meets a lower one the ground drops in a steep, rough rock wall, starting exactly at
 * the edge of the high cell (where the game's cliff rim is). Nectar's cliff shaping then puts the
 * rock wall texture on the steep faces and the ground texture on top.
 *
 * Coordinates: canvas iso point (i, j) = world X (i - iCentre) * unit, Z (j - jCentre) * unit,
 * the same mapping the 3D view uses (its camera looks at the canvas centre). One height level is
 * cellH / 2 screen pixels, which at the 30 degree camera is (cellH / 2) / (cos 30 * px per unit).
 */
import * as THREE from 'three';
import type { CanvasImage, GridType } from '../types';
import { GRID_CONFIGS, CANVAS_WIDTH, CANVAS_HEIGHT } from '../constants';
import { initGlbModel } from './threeDMaterialHelper';

export const PROCEDURAL_TERRAIN_PREFIX = 'procedural://terrain';

export function isProceduralTerrainUrl(url: string | undefined): boolean {
    return typeof url === 'string' && url.startsWith(PROCEDURAL_TERRAIN_PREFIX);
}

export interface TerrainDef {
    i0: number;          // iso column of the first cell
    j0: number;          // iso row of the first cell
    cols: number;
    rows: number;
    heights: number[];   // levels per cell, row by row
    sub: number;         // mesh samples per cell edge
    wallRun: number;     // horizontal length of a wall, in cells (0.15 = very steep)
    roughness: number;   // 0..1 rock wobble of rims and walls
    seed: number;
    cellW: number;
    cellH: number;
    /** Cliff rim segments (Theater Forge cliff_lines.json), in cells from the first cell's corner. High ground is on the side where cross(b - a, p - a) < 0. */
    rims?: { ax: number; ay: number; bx: number; by: number; hi: number; lo: number }[];
}

const PX_PER_UNIT = CANVAS_HEIGHT / 74.8;
const COS30 = Math.cos(Math.PI / 6);

export function worldUnit(cellH: number): number {
    return (74.8 / CANVAS_HEIGHT) * cellH * Math.SQRT2;
}

export function levelHeight(cellH: number): number {
    return (cellH / 2) / (COS30 * PX_PER_UNIT);
}

export function canvasCentreIso(cellW: number, cellH: number): { i: number; j: number } {
    const u = (CANVAS_WIDTH / 2) / (cellW / 2), v = (CANVAS_HEIGHT / 2) / (cellH / 2);
    return { i: (v + u) / 2, j: (v - u) / 2 };
}

function minHeightOf(img: CanvasImage): number {
    let h = Infinity;
    for (const c of img.tmpCells || []) h = Math.min(h, c.height || 0);
    return h === Infinity ? 0 : h;
}

/** Cell heights of the given tiles, gaps filled from the nearest covered cell. */
export function buildTerrainDef(
    images: CanvasImage[],
    gridType: GridType,
    opts?: Partial<Pick<TerrainDef, 'sub' | 'wallRun' | 'roughness' | 'seed'>>,
    cliffLines?: Record<string, { lines: [number, number][][]; hi: number; lo: number }> | null
): TerrainDef | null {
    const cfg = GRID_CONFIGS[gridType] || { width: 48, height: 24 };
    const known = new Map<string, number>();
    for (const img of images) {
        if (!img.tmpCells || img.tmpCells.length === 0) continue;
        const base = minHeightOf(img);
        for (const c of img.tmpCells) {
            const h = (c.height || 0) - base + (img.heightLevel || 0);
            const k = `${img.gridX + c.col},${img.gridY + c.row}`;
            known.set(k, Math.max(known.get(k) ?? -Infinity, h));
        }
    }
    if (known.size === 0) return null;
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (const k of known.keys()) {
        const [i, j] = k.split(',').map(Number);
        i0 = Math.min(i0, i); j0 = Math.min(j0, j); i1 = Math.max(i1, i); j1 = Math.max(j1, j);
    }
    const M = 1;
    i0 -= M; j0 -= M; i1 += M; j1 += M;
    const cols = i1 - i0 + 1, rows = j1 - j0 + 1;
    const heights = new Array<number>(cols * rows).fill(NaN);
    const queue: number[] = [];
    for (const [k, h] of known) {
        const [i, j] = k.split(',').map(Number);
        const idx = (j - j0) * cols + (i - i0);
        heights[idx] = h;
        queue.push(idx);
    }
    // multi-source flood fill (nearest covered cell)
    for (let q = 0; q < queue.length; q++) {
        const idx = queue[q];
        const x = idx % cols, y = Math.floor(idx / cols);
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of nb) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            const n = ny * cols + nx;
            if (Number.isNaN(heights[n])) { heights[n] = heights[idx]; queue.push(n); }
        }
    }
    // Cliff rims: the faces run along these lines (straight diagonals like the game), not along cell edges.
    const rims: NonNullable<TerrainDef['rims']> = [];
    if (cliffLines) {
        for (const img of images) {
            const key = (img.name || '').toLowerCase().replace(/\.[a-z0-9]+$/, '');
            const info = cliffLines[key];
            if (!info || !img.tmpCells) continue;
            const base = minHeightOf(img);
            const hi = info.hi - base + (img.heightLevel || 0);
            const lo = info.lo - base + (img.heightLevel || 0);
            for (const line of info.lines) {
                for (let k = 0; k + 1 < line.length; k++) {
                    rims.push({
                        ax: img.gridX + line[k][0] - i0, ay: img.gridY + line[k][1] - j0,
                        bx: img.gridX + line[k + 1][0] - i0, by: img.gridY + line[k + 1][1] - j0,
                        hi, lo,
                    });
                }
            }
        }
    }
    return {
        rims: rims.length ? rims : undefined,
        i0, j0, cols, rows, heights,
        sub: opts?.sub ?? 6,
        wallRun: opts?.wallRun ?? 0.22,
        roughness: opts?.roughness ?? 0.5,
        seed: opts?.seed ?? 1,
        cellW: cfg.width,
        cellH: cfg.height,
    };
}

function hash(ix: number, iy: number, seed: number): number {
    let h = (ix * 374761393 + iy * 668265263 + seed * 1274126177) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = h ^ (h >>> 16);
    return ((h >>> 0) % 100000) / 100000;
}

function vnoise(x: number, y: number, seed: number): number {
    const ix = Math.floor(x), iy = Math.floor(y);
    const tx = x - ix, ty = y - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
    return (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * 2 - 1;
}

function fbm(x: number, y: number, seed: number): number {
    return vnoise(x, y, seed) * 0.55 + vnoise(x * 2.1, y * 2.1, seed + 3) * 0.3 + vnoise(x * 4.3, y * 4.3, seed + 7) * 0.15;
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const rimIndexCache = new WeakMap<TerrainDef, Map<string, number[]>>();

/** Segments near each cell (within 2 cells), for fast lookups. */
function rimIndex(def: TerrainDef): Map<string, number[]> {
    let m = rimIndexCache.get(def);
    if (m) return m;
    m = new Map();
    (def.rims || []).forEach((r, idx) => {
        const x0 = Math.floor(Math.min(r.ax, r.bx)) - 2, x1 = Math.ceil(Math.max(r.ax, r.bx)) + 2;
        const y0 = Math.floor(Math.min(r.ay, r.by)) - 2, y1 = Math.ceil(Math.max(r.ay, r.by)) + 2;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const k = `${x},${y}`;
            if (!m!.has(k)) m!.set(k, []);
            m!.get(k)!.push(idx);
        }
    });
    rimIndexCache.set(def, m);
    return m;
}

/**
 * Height from the nearest cliff rim: full height on the high side, a steep rough face down to the
 * low height on the other side. Returns null far from any rim.
 */
function rimHeightAt(def: TerrainDef, u: number, v: number): { h: number; wall: number; weight: number } | null {
    if (!def.rims) return null;
    const list = rimIndex(def).get(`${Math.floor(u)},${Math.floor(v)}`);
    if (!list || list.length === 0) return null;
    let best = Infinity, bestSigned = 0, bestR = def.rims[list[0]];
    for (const idx of list) {
        const r = def.rims[idx];
        const dx = r.bx - r.ax, dy = r.by - r.ay;
        const len2 = dx * dx + dy * dy || 1e-9;
        let t = ((u - r.ax) * dx + (v - r.ay) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const px = r.ax + dx * t, py = r.ay + dy * t;
        const d = Math.hypot(u - px, v - py);
        if (d < best - 1e-9) {
            best = d;
            const cross = dx * (v - r.ay) - dy * (u - r.ax);
            bestSigned = cross < 0 ? -d : d; // negative = high side
            bestR = r;
        }
    }
    if (best > 1.6) return null;
    const run = Math.max(0.05, def.wallRun);
    // rough face: the rim line wanders a little along its length
    const wob = def.roughness * 0.16 * fbm(u * 2.3 + 5.1, v * 2.3 - 3.7, def.seed + 41);
    const sdist = bestSigned + wob;
    let h: number, wall = 0;
    if (sdist <= 0) {
        h = bestR.hi;
        // small rounding of the lip
        const lip = smooth(-sdist / 0.12);
        h = bestR.hi - (1 - lip) * 0.25;
    } else {
        const t = smooth(sdist / run);
        h = bestR.hi - (bestR.hi - bestR.lo) * t;
        wall = t > 0 && t < 1 ? 1 - Math.abs(t * 2 - 1) : 0;
    }
    if (wall > 0) h += wall * def.roughness * 0.9 * fbm(u * 5.5 + h * 0.4, v * 5.5 - h * 0.4, def.seed + 29);
    const weight = 1 - smooth((best - 0.9) / 0.7);
    return { h, wall, weight };
}

/** Height in levels at iso point (u, v) inside the terrain (u, v in cells from the first cell's corner). */
export function terrainHeightAt(def: TerrainDef, u: number, v: number): { h: number; wall: number } {
    const rim = rimHeightAt(def, u, v);
    if (rim && rim.weight >= 0.999) return { h: rim.h, wall: rim.wall };
    const cellBased = cellHeightAt(def, u, v);
    if (!rim || rim.weight <= 0) return cellBased;
    return { h: cellBased.h * (1 - rim.weight) + rim.h * rim.weight, wall: Math.max(cellBased.wall * (1 - rim.weight), rim.wall) };
}

function cellHeightAt(def: TerrainDef, u: number, v: number): { h: number; wall: number } {
    const r = def.roughness;
    // rough rims: wobble the point a little before measuring distances
    const wu = u + r * 0.18 * fbm(u * 1.7, v * 1.7, def.seed);
    const wv = v + r * 0.18 * fbm(u * 1.7 + 19.3, v * 1.7 - 7.1, def.seed + 11);
    const cx = Math.min(def.cols - 1, Math.max(0, Math.floor(wu)));
    const cy = Math.min(def.rows - 1, Math.max(0, Math.floor(wv)));
    const own = def.heights[cy * def.cols + cx];
    let h = own, wall = 0;
    const run = Math.max(0.05, def.wallRun);
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= def.cols || ny >= def.rows) continue;
            const hn = def.heights[ny * def.cols + nx];
            if (hn <= own) continue;
            // distance from the point to that higher cell's square
            const ddx = Math.max(nx - wu, 0, wu - (nx + 1));
            const ddy = Math.max(ny - wv, 0, wv - (ny + 1));
            const d = Math.sqrt(ddx * ddx + ddy * ddy);
            const t = smooth(d / run);
            const cand = hn - (hn - own) * t;
            if (cand > h) { h = cand; wall = t > 0 && t < 1 ? 1 - Math.abs(t * 2 - 1) : 0; }
        }
    }
    // rocky relief on the wall faces only
    if (wall > 0) h += wall * r * 0.6 * fbm(u * 4.5, v * 4.5 + h * 0.7, def.seed + 23);
    return { h, wall };
}

/** The 3D group of a terrain object (the mesh is built in the object's local space). */
export function createProceduralTerrainGroup(objId: string, def: TerrainDef): THREE.Group {
    const unit = worldUnit(def.cellH);
    const lvl = levelHeight(def.cellH);
    const nx = def.cols * def.sub + 1, nz = def.rows * def.sub + 1;
    const pos = new Float32Array(nx * nz * 3);
    const uv = new Float32Array(nx * nz * 2);
    for (let z = 0; z < nz; z++) {
        for (let x = 0; x < nx; x++) {
            const u = x / def.sub, v = z / def.sub;
            const { h } = terrainHeightAt(def, u, v);
            const k = z * nx + x;
            pos[k * 3] = u * unit;
            pos[k * 3 + 1] = h * lvl;
            pos[k * 3 + 2] = v * unit;
            uv[k * 2] = u;
            uv[k * 2 + 1] = v;
        }
    }
    const idx: number[] = [];
    for (let z = 0; z < nz - 1; z++) {
        for (let x = 0; x < nx - 1; x++) {
            const a = z * nx + x, b = a + 1, c = a + nx, d = c + 1;
            // counter-clockwise seen from above (+Y)
            idx.push(a, c, b, b, c, d);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(idx);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'TheaterTerrain';
    mesh.userData.id = objId;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const wrapper = new THREE.Group();
    wrapper.add(mesh);
    wrapper.userData.id = objId;
    initGlbModel(wrapper);
    return wrapper;
}

/** World position of a terrain object (its local origin is the first cell's corner, at ground level). */
export function terrainPosition(def: TerrainDef): { x: number; y: number; z: number } {
    const unit = worldUnit(def.cellH);
    const c = canvasCentreIso(def.cellW, def.cellH);
    return { x: (def.i0 - c.i) * unit, y: 0, z: (def.j0 - c.j) * unit };
}
