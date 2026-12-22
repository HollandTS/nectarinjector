import * as THREE from 'three';

/**
 * Cheap "did anything visible change?" check for the 3D view, used by Cool GPU mode.
 *
 * It walks the scene once per animation frame and folds into one number everything that
 * changes what a frame looks like: object transforms and visibility, geometry and its
 * attribute versions (displacement, sculpting), instanced matrices (scatter), material and
 * texture versions, and the camera. Walking a few hundred nodes on the CPU costs far less
 * than drawing a 3400x2600 frame on the GPU, so the loop only draws when this number moves.
 */
let scratch = 0;

const mix = (h: number, v: number): number => {
    // FNV-1a style mix of a 32-bit value into the running hash.
    scratch = (v * 1000003) | 0;
    h ^= scratch;
    return Math.imul(h, 16777619) >>> 0;
};

const mixFloat = (h: number, v: number): number => mix(h, Math.round((Number.isFinite(v) ? v : 0) * 4096));

const mixString = (h: number, s: string): number => {
    for (let i = 0; i < s.length; i++) h = mix(h, s.charCodeAt(i));
    return h;
};

const mixMaterial = (h: number, material: THREE.Material | THREE.Material[] | undefined | null): number => {
    if (!material) return h;
    const list = Array.isArray(material) ? material : [material];
    for (const m of list) {
        if (!m) continue;
        h = mixString(h, m.uuid);
        h = mix(h, m.version);
        h = mix(h, m.visible ? 1 : 0);
        h = mixFloat(h, m.opacity);
        const anyM = m as any;
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'displacementMap', 'bumpMap', 'alphaMap', 'emissiveMap']) {
            const tex = anyM[key] as THREE.Texture | null | undefined;
            if (tex) {
                h = mixString(h, tex.uuid);
                h = mix(h, tex.version);
            }
        }
        if (anyM.color instanceof THREE.Color) {
            h = mixFloat(h, anyM.color.r);
            h = mixFloat(h, anyM.color.g);
            h = mixFloat(h, anyM.color.b);
        }
        // Custom shader uniforms (cliff/slope/transition/palette shaders keep them here).
        const uniformSets = [anyM.userData?.shaderUniforms, anyM.userData?.scatterUniforms, anyM.userData?.shader?.uniforms] as (Record<string, { value: unknown }> | undefined)[];
        for (const uniforms of uniformSets) {
            if (!uniforms) continue;
            for (const name in uniforms) {
                const value = uniforms[name]?.value as any;
                if (typeof value === 'number') h = mixFloat(h, value);
                else if (typeof value === 'boolean') h = mix(h, value ? 1 : 0);
                else if (value && typeof value === 'object') {
                    if (typeof value.x === 'number') h = mixFloat(h, value.x);
                    if (typeof value.y === 'number') h = mixFloat(h, value.y);
                    if (typeof value.z === 'number') h = mixFloat(h, value.z);
                    if (typeof value.r === 'number') { h = mixFloat(h, value.r); h = mixFloat(h, value.g); h = mixFloat(h, value.b); }
                    if (typeof value.uuid === 'string') h = mixString(h, value.uuid);
                    if (typeof value.version === 'number') h = mix(h, value.version);
                }
            }
        }
    }
    return h;
};

export function computeSceneRenderSignature(scene: THREE.Scene, camera: THREE.Camera): string {
    let h = 2166136261;
    let count = 0;
    scene.traverse((obj) => {
        count++;
        h = mixString(h, obj.uuid);
        h = mix(h, obj.visible ? 1 : 0);
        const e = obj.matrixWorld.elements;
        for (let i = 0; i < 16; i++) h = mixFloat(h, e[i]);
        const p = obj.position, r = obj.rotation, s = obj.scale;
        h = mixFloat(h, p.x); h = mixFloat(h, p.y); h = mixFloat(h, p.z);
        h = mixFloat(h, r.x); h = mixFloat(h, r.y); h = mixFloat(h, r.z);
        h = mixFloat(h, s.x); h = mixFloat(h, s.y); h = mixFloat(h, s.z);

        const anyObj = obj as any;
        const geometry = anyObj.geometry as THREE.BufferGeometry | undefined;
        if (geometry && geometry.isBufferGeometry) {
            h = mixString(h, geometry.uuid);
            const attrs = geometry.attributes;
            for (const name in attrs) {
                const a = attrs[name] as THREE.BufferAttribute;
                h = mix(h, a.version ?? 0);
                h = mix(h, a.count ?? 0);
            }
            if (geometry.index) h = mix(h, geometry.index.version);
            h = mix(h, geometry.drawRange.count === Infinity ? -1 : geometry.drawRange.count);
        }
        if (anyObj.isInstancedMesh) {
            h = mix(h, anyObj.count);
            h = mix(h, anyObj.instanceMatrix?.version ?? 0);
            h = mix(h, anyObj.instanceColor?.version ?? 0);
        }
        if (anyObj.isLight) {
            h = mixFloat(h, anyObj.intensity);
        }
        h = mixMaterial(h, anyObj.material);
    });
    camera.updateMatrixWorld();
    const ce = camera.matrixWorld.elements;
    for (let i = 0; i < 16; i++) h = mixFloat(h, ce[i]);
    const anyCam = camera as any;
    if (anyCam.isOrthographicCamera) {
        h = mixFloat(h, anyCam.left); h = mixFloat(h, anyCam.right);
        h = mixFloat(h, anyCam.top); h = mixFloat(h, anyCam.bottom); h = mixFloat(h, anyCam.zoom);
    }
    return `${count}:${h}`;
}

/**
 * Frees the GPU memory of a removed object: geometries and materials. Textures are left alone
 * because the 3D view shares them between objects through its texture cache.
 */
export function disposeObject3D(root: THREE.Object3D): void {
    const visit = (obj: THREE.Object3D) => {
        // Scatter items share cached GLB geometry between objects: leave that group alone.
        if (obj.name === '__SurfaceScatterGroup__') return;
        const anyObj = obj as any;
        if (anyObj.geometry && typeof anyObj.geometry.dispose === 'function') anyObj.geometry.dispose();
        const mats = Array.isArray(anyObj.material) ? anyObj.material : anyObj.material ? [anyObj.material] : [];
        for (const m of mats) if (m && typeof m.dispose === 'function') m.dispose();
        for (const child of obj.children) visit(child);
    };
    visit(root);
}
