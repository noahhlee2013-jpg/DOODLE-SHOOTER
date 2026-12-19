// Gore for the doodles: bullet holes you can see straight through, bodies cut in two along the
// exact path of the sword, and a different way of going down for every weapon.
//
// Holes: a disc that writes depth but no colour is drawn after the world and before the doodle,
// so the doodle cannot draw where the disc is and the world behind it shows through. A ragged red
// rim is drawn around it. Discs are parented to the head or chest, so they ride along with any
// animation, ragdoll or flying head.
//
// Slicing: the figure is cloned. Each copy gets materials clipped by the cut plane (one keeps the
// side above it, the other the side below) and shows its inside as solid red ink. The planes are
// stored in each half's own space and re-applied every frame, so the cut stays on the body while
// the halves fly, fall and tumble.
import * as THREE from 'three';
import { makeInkMaterial, makeCutMaterial, INK } from './render.js';
import { rand, clamp } from './util.js';

const _m = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _n = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1);
const easeIn = (t) => t * t, easeOut = (t) => 1 - (1 - t) * (1 - t), smooth = (t) => t * t * (3 - 2 * t);

// ---------------- holes ----------------
const holeGeo = new THREE.CircleGeometry(1, 18);
function ragged(inner, outer, seed) {
  const g = new THREE.RingGeometry(inner, outer, 18, 1); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y); if (r < (inner + outer) / 2) continue; const a = Math.atan2(y, x); const k = 1 + 0.2 * Math.sin(a * 5 + seed) + 0.14 * Math.sin(a * 11 + seed * 2.3); p.setXY(i, x * k, y * k); }
  return g;
}
const rimGeos = [ragged(1.0, 1.5, 0.3), ragged(1.0, 1.6, 2.1), ragged(1.0, 1.45, 4.4)];
const burnGeo = new THREE.RingGeometry(0.88, 1.06, 18, 1);
const holeMat = new THREE.MeshBasicMaterial({ colorWrite: false });
const rimMat = makeInkMaterial({ ink: INK.RED, fill: true, side: THREE.DoubleSide });
const burnMat = makeInkMaterial({ ink: INK.BLACK, fill: true, side: THREE.DoubleSide });
export const HOLE_ORDER = 1, BODY_ORDER = 2;

// Puts a hole where a ray going `dir` through `point` meets the head or chest ellipsoid, and
// another where it comes out if `exit`. Returns the world position of the exit wound (or null).
export function addHole(e, part, point, dir, size, exit = false) {
  const E = e.ell && e.ell[part === 'hips' ? 'torso' : part]; if (!E || !E.g || (e.holes || 0) >= 14) return null;
  const g = E.g; g.updateWorldMatrix(true, false); _m.copy(g.matrixWorld).invert();
  const p0 = _a.copy(point).addScaledVector(dir, -2).applyMatrix4(_m), p1 = _b.copy(point).addScaledVector(dir, 2).applyMatrix4(_m);
  const ld = _c.subVectors(p1, p0), q0 = _d.subVectors(p0, E.c).divide(E.r), qd = _e.copy(ld).divide(E.r);
  const A = qd.dot(qd), B = 2 * q0.dot(qd), C = q0.dot(q0) - 1, disc = B * B - 4 * A * C;
  if (disc <= 0) return null;
  const sq = Math.sqrt(disc), t0 = (-B - sq) / (2 * A), t1 = (-B + sq) / (2 * A);
  const rl = size / g.getWorldScale(_s).x; e.holes = (e.holes || 0) + 1;
  placeHole(g, E, _n.copy(p0).addScaledVector(ld, t0), rl);
  if (!exit) return null;
  const pe = new THREE.Vector3().copy(p0).addScaledVector(ld, t1); placeHole(g, E, pe.clone(), rl * 1.45);
  return pe.applyMatrix4(g.matrixWorld);
}
function placeHole(g, E, p, rl) {
  const nrm = _s.subVectors(p, E.c).divide(E.r).divide(E.r).normalize();
  const lift = 0.006 + (rl * rl) / (2 * Math.min(E.r.x, E.r.y, E.r.z));
  _q.setFromUnitVectors(_Z, nrm); _q2.setFromAxisAngle(_Z, rand(0, Math.PI * 2)); _q.multiply(_q2);
  const hole = new THREE.Mesh(holeGeo, holeMat); hole.renderOrder = HOLE_ORDER; hole.position.copy(p).addScaledVector(nrm, lift); hole.quaternion.copy(_q); hole.scale.setScalar(rl); hole.userData.gore = true;
  const rim = new THREE.Mesh(rimGeos[(Math.random() * 3) | 0], rimMat); rim.renderOrder = BODY_ORDER + 1; rim.position.copy(p).addScaledVector(nrm, lift + 0.004); rim.quaternion.copy(_q); rim.scale.setScalar(rl); rim.userData.gore = true;
  const burn = new THREE.Mesh(burnGeo, burnMat); burn.renderOrder = BODY_ORDER + 1; burn.position.copy(p).addScaledVector(nrm, lift + 0.005); burn.quaternion.copy(_q); burn.scale.setScalar(rl); burn.userData.gore = true;
  g.add(hole, rim, burn);
}

// ---------------- slicing ----------------
function cutMaterials(root, plane, cache) {
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material; let c = cache.get(m);
    if (!c) {
      if (m.isShaderMaterial && m.inkOpts) c = makeCutMaterial(m, plane);
      else { c = m.clone(); c.clippingPlanes = [plane]; }
      cache.set(m, c);
    }
    o.material = c;
  });
}
// Cuts the figure along a world plane (unit normal n through point p). Returns the half on the
// +n side, detached and ready to fly, and keeps the -n half as the figure itself.
export function slice(e, scene, n, p) {
  const root = e.root; root.updateMatrixWorld(true);
  const upper = root.clone(true); scene.add(upper); upper.updateMatrixWorld(true);
  const planeU = new THREE.Plane().setFromNormalAndCoplanarPoint(n, p), planeL = planeU.clone().negate();
  cutMaterials(upper, planeU, new Map()); cutMaterials(root, planeL, new Map());
  const inv = new THREE.Matrix4();
  const halves = [
    { obj: upper, world: planeU, local: planeU.clone().applyMatrix4(inv.copy(upper.matrixWorld).invert()) },
    { obj: root, world: planeL, local: planeL.clone().applyMatrix4(inv.copy(root.matrixWorld).invert()) },
  ];
  e.cut = { halves };
  return upper;
}
// keeps each half's cut on its body as it moves
export function updateCut(e) {
  if (!e.cut) return;
  for (const h of e.cut.halves) { if (!h.obj.parent) continue; h.obj.updateMatrixWorld(true); h.world.copy(h.local).applyMatrix4(h.obj.matrixWorld); }
}
// wraps an object in a pivot at a world point, so a tumbling half spins around its middle
export function pivotAt(obj, scene, point) {
  const pv = new THREE.Group(); pv.position.copy(point); scene.add(pv); pv.updateMatrixWorld(true); pv.attach(obj); return pv;
}

// ---------------- the ways down ----------------
// kind: crumple (legs buckle, fall forward), blown (thrown off the feet), spin (spun round by a
// heavy round), hang (stands a moment, headless, then drops), sliced (the lower half's version of hang)
export function startDeath(e, kind, dir, opts = {}) {
  const J = e.J; if (!J || !J.legL || !J.hips) return false;
  const flat = new THREE.Vector3(dir.x, 0, dir.z); if (flat.lengthSq() < 1e-4) flat.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).negate(); flat.normalize();
  const D = e.death = { kind, t: 0, dir: flat, yaw: e.yaw, spin: 0, tilt: 0, pos: e.root.position.clone(), vel: new THREE.Vector3(), landed: false, delay: opts.delay ?? 0, fall: opts.fallDir ? opts.fallDir.clone().setY(0).normalize() : flat.clone(), twitch: opts.twitch ?? 0, ground: e.root.position.y, side: Math.random() < 0.5 ? -1 : 1, splat: false };
  if (kind === 'blown') { const sp = opts.speed ?? 9; D.vel.copy(flat).multiplyScalar(sp); D.vel.y = opts.up ?? 3.6; }
  if (kind === 'spin') { D.vel.copy(flat).multiplyScalar(opts.speed ?? 3.2); D.spinDir = Math.random() < 0.5 ? -1 : 1; }
  // the pose at the moment of death, so limbs move from where they were
  D.j0 = {}; for (const k of ['hips', 'torso', 'headG', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR']) if (J[k]) D.j0[k] = J[k].rotation.clone();
  D.hipY = J.hips.position.y;
  return true;
}
const lerp = (a, b, t) => a + (b - a) * t;
function pose(e, D, w) {
  // w: { legs, shins, hipDrop, torso, head, arms, armOut, legSpread }
  const J = e.J, j0 = D.j0;
  const set = (k, x, z = 0, y = 0) => { const o = J[k]; if (!o || !o.parent || !j0[k]) return; o.rotation.set(lerp(j0[k].x, x, w.k), lerp(j0[k].y, y, w.k), lerp(j0[k].z, z, w.k)); };
  set('legL', w.legs, -w.legSpread); set('legR', w.legs * (w.asym ?? 1), w.legSpread);
  set('shinL', w.shins); set('shinR', w.shins * (w.asym ?? 1));
  set('torso', w.torso, w.torsoZ || 0); set('headG', w.head, w.headZ || 0);
  set('armL', w.arms, -w.armOut); set('armR', w.arms * 0.8, w.armOut); set('foreL', w.fore || 0); set('foreR', w.fore || 0);
  J.hips.position.y = lerp(D.hipY, D.hipY - w.hipDrop, w.k);
}
export function updateDeath(e, dt, world, eff) {
  const D = e.death; if (!D) return;
  D.t += dt; const t = D.t - D.delay;
  const R = e.root;
  if (D.kind === 'blown') {
    if (!D.landed) {
      D.vel.y -= 22 * dt; _a.copy(D.pos); D.pos.addScaledVector(D.vel, dt);
      // into a wall: stop dead, slide down it
      _b.subVectors(D.pos, _a); const len = _b.length();
      if (len > 1e-5) { _b.divideScalar(len); _c.copy(_a); _c.y += 0.9; const hit = world.raycast(_c, _b, len + 0.45); if (hit && Math.abs(hit.normal.y) < 0.6) { D.pos.copy(_a); D.vel.x *= -0.15; D.vel.z *= -0.15; if (!D.splat) { D.splat = true; eff.splat(hit.point, hit.normal, INK.RED, 1.2, _b, 4); } } }
      const top = D.pos.y + 1.2, gy = world.groundBelow(D.pos.x, top, D.pos.z, 6);
      if (D.vel.y < 0 && gy > top - 5.99 && D.pos.y <= gy) { D.pos.y = gy; D.landed = true; D.vel.y = 0; eff.splat(_a.set(D.pos.x, gy + 0.02, D.pos.z), _up, INK.RED, 1.4, null, 4); }
    } else { const f = Math.exp(-7 * dt); D.vel.x *= f; D.vel.z *= f; D.pos.x += D.vel.x * dt; D.pos.z += D.vel.z * dt; }
    D.tilt = Math.min(1.5, D.tilt + dt * (D.landed ? 9 : 4.2));
    const fl = clamp(D.t / 0.25, 0, 1);
    pose(e, D, { k: fl, legs: -0.9, shins: 0.5, hipDrop: 0, torso: -0.5, head: -0.6, arms: -2.4, armOut: 0.9, legSpread: 0.35, fore: -0.6, asym: 0.6 });
    setRoot(e, D, D.pos, D.tilt, D.dir);
    return;
  }
  if (D.kind === 'spin') {
    const u = clamp(D.t / 0.7, 0, 1);
    D.spin = D.spinDir * Math.PI * 2.1 * easeOut(u);
    D.pos.addScaledVector(D.vel, dt); D.vel.multiplyScalar(Math.exp(-4.5 * dt));
    const top = D.pos.y + 1.2, gy = world.groundBelow(D.pos.x, top, D.pos.z, 4); if (gy > top - 3.99) D.pos.y = gy;
    const ft = clamp((D.t - 0.35) / 0.45, 0, 1);
    D.tilt = 1.48 * easeIn(ft) + (ft >= 1 ? Math.sin(Math.min(1, (D.t - 0.8) / 0.3) * Math.PI) * 0.06 : 0);
    pose(e, D, { k: clamp(D.t / 0.3, 0, 1), legs: -0.5, shins: 0.9, hipDrop: 0.15, torso: 0.4, torsoZ: D.spinDir * 0.4, head: 0.5, arms: -1.2, armOut: 1.3, legSpread: 0.25, asym: 0.4 });
    setRoot(e, D, D.pos, D.tilt, D.fall, D.spin);
    return;
  }
  // crumple / hang / sliced: stand (maybe twitching), buckle at the knees, then go down
  if (t < 0) {
    const tw = D.twitch * Math.max(0, 1 + t / Math.max(D.delay, 0.01));
    const J = e.J; if (J.torso) { J.torso.rotation.z = D.j0.torso.z + Math.sin(D.t * 47) * 0.08 * tw; J.torso.rotation.x = D.j0.torso.x + Math.sin(D.t * 31) * 0.05 * tw; }
    if (D.kind === 'hang') pose(e, D, { k: clamp(D.t / 0.25, 0, 1), legs: 0, shins: 0, hipDrop: 0, torso: 0.15, head: 0, arms: 0.15, armOut: 0.5, legSpread: 0.1 });
    setRoot(e, D, D.pos, 0, D.fall);
    return;
  }
  const bk = clamp(t / 0.32, 0, 1), b = easeIn(bk);
  // a shot from in front staggers them back a step as they go
  if (D.kind === 'crumple' && t < 0.3) D.pos.addScaledVector(D.dir, dt * 1.6 * (1 - t / 0.3));
  pose(e, D, { k: b, legs: -1.3, shins: 2.0, hipDrop: 0.46, torso: 0.55, torsoZ: D.side * 0.15, head: 0.55, headZ: D.side * 0.3, arms: -0.35, armOut: 0.35, legSpread: 0.12, fore: -0.3, asym: 0.85 });
  const ft = clamp((t - 0.22) / 0.5, 0, 1);
  D.tilt = 1.42 * easeIn(ft) + (ft >= 1 ? Math.sin(Math.min(1, (t - 0.72) / 0.28) * Math.PI) * 0.07 : 0);
  if (ft >= 1 && !D.splat) { D.splat = true; e.root.updateMatrixWorld(true); eff.bloodPool(D.pos.clone().addScaledVector(D.fall, 1.1), rand(1.1, 1.6), e.T && e.T.ink === INK.BLACK ? INK.BLACK : INK.RED); }
  setRoot(e, D, D.pos, D.tilt, D.fall);
}
// root: standing at pos, turned to its yaw (+ any spin), tipped over toward `dir` by `tilt`
function setRoot(e, D, pos, tilt, dir, spin = 0) {
  const R = e.root; R.position.copy(pos);
  _q.setFromAxisAngle(_up, D.yaw + spin);
  if (tilt > 0) { _a.crossVectors(_up, dir); if (_a.lengthSq() < 1e-6) _a.set(1, 0, 0); _a.normalize(); _q2.setFromAxisAngle(_a, tilt); _q.premultiply(_q2); }
  R.quaternion.copy(_q);
}
// figures that have a hole get drawn after the holes; everything on them is marked once at spawn
export function markBody(root) { root.traverse((o) => { if (o.isMesh && !o.userData.gore) o.renderOrder = BODY_ORDER; }); }
