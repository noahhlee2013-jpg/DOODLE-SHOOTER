// Shared geometry for anything spawned again and again (enemies, other players, grenades).
// Every figure used to build its own few dozen geometries, upload them on its first frame (a
// hitch on every spawn) and never free them when it died. Now each distinct shape is built and
// uploaded once and every figure reuses it. Nothing here is ever disposed: the set is small and fixed.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cache = new Map();
const keyOf = (args) => args.map((v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : String(v))).join(',');
function get(key, make) { let g = cache.get(key); if (!g) { g = make(); g.userData.shared = true; cache.set(key, g); } return g; }

export const G = {
  box: (w, h, d) => get('b' + keyOf([w, h, d]), () => new THREE.BoxGeometry(w, h, d)),
  sphere: (...a) => get('s' + keyOf(a), () => new THREE.SphereGeometry(...a)),
  cyl: (...a) => get('c' + keyOf(a), () => new THREE.CylinderGeometry(...a)),
  cone: (...a) => get('k' + keyOf(a), () => new THREE.ConeGeometry(...a)),
  torus: (...a) => get('t' + keyOf(a), () => new THREE.TorusGeometry(...a)),
  // a limb stroke with a slight bow; four bow variants per size keep figures from looking cloned
  limb(len, r, bow, variant) {
    const v = variant & 3; const k = 'l' + keyOf([len, r, bow, v]);
    return get(k, () => {
      const sx = [0.7, -0.55, 0.2, -0.9][v], sz = [-0.4, 0.8, -0.95, 0.35][v];
      const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(sx * bow, -len * 0.5, sz * bow + bow * 0.6), new THREE.Vector3(0, -len, 0));
      return new THREE.TubeGeometry(c, 5, r, 6, false);
    });
  },
  tube: (key, make) => get('u' + key, make),
  get size() { return cache.size; },
};

// Fewer draw calls per figure: inside every group, the rigid meshes that share a material (a
// face's eyes, brows and mouth; a hat; a hand and its forearm; a gun's parts) become one mesh.
// Joints, hit markers and anything in `keep` are left alone so animation and dismemberment work
// exactly as before. Merged shapes are cached by their parts and placement, so a figure type
// builds them once; a grunt goes from ~25 draw calls to ~14.
const merged = new Map();
export function mergeStatic(root, keep) {
  const groups = []; root.traverse((o) => { if (o.children.length > 1) groups.push(o); });
  for (const g of groups) {
    const byMat = new Map();
    for (const ch of g.children) {
      if (!ch.isMesh || ch.isInstancedMesh || keep.has(ch) || ch.children.length || !ch.visible || !ch.geometry.index) continue;
      let list = byMat.get(ch.material); if (!list) byMat.set(ch.material, (list = [])); list.push(ch);
    }
    for (const [mat, list] of byMat) {
      if (list.length < 2) continue;
      let key = '';
      for (const m of list) { m.updateMatrix(); key += m.geometry.uuid + ':' + m.matrix.elements.map((v) => Math.round(v * 1e4)).join(',') + '|'; }
      let geo = merged.get(key);
      if (geo === undefined) {
        const parts = list.map((m) => { const c = m.geometry.clone(); c.applyMatrix4(m.matrix); return c; });
        geo = mergeGeometries(parts, false) || null; for (const c of parts) c.dispose();
        if (geo) geo.userData.shared = true; merged.set(key, geo);
      }
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat); g.add(mesh); for (const m of list) g.remove(m);
    }
  }
}
export const mergedCount = () => merged.size;
