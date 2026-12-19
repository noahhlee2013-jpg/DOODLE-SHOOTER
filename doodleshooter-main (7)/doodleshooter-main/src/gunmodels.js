// First-person weapon models, built from real proportions: an M4-style carbine, a pump shotgun,
// a bolt-action sniper with a full scope, and a katana with a curved blade, hamon, tsuba and a
// wrapped handle. Everything is drawn by the ink renderer, so the extra detail shows up as pen
// lines: rail teeth, M-LOK slots, vent rib, pump grooves, scope turrets, the diamond wrap.
// Parts that move (magazine, pump, bolt, left hand) stay separate; the rest is merged per material.
import * as THREE from 'three';
import { makeInkMaterial, INK } from './render.js';
import { mergeStatic } from './geocache.js';
import { TAU } from './util.js';

function mesh(geo, mat, parent, x, y, z, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m; }
const bx = (w, h, d, x, y, z, mat, p, rx = 0, ry = 0, rz = 0) => mesh(new THREE.BoxGeometry(w, h, d), mat, p, x, y, z, rx, ry, rz);
// a cylinder along an axis; r2 makes it a frustum (along z: r at the back (+z) end, r2 at the front (-z) end)
function cyl(r, len, x, y, z, mat, p, axis = 'z', seg = 12, r2 = null) {
  const g = new THREE.CylinderGeometry(r2 ?? r, r, len, seg);
  if (axis === 'z') g.rotateX(-Math.PI / 2); else if (axis === 'x') g.rotateZ(-Math.PI / 2);
  return mesh(g, mat, p, x, y, z);
}
const sph = (r, x, y, z, mat, p, seg = 10) => mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), mat, p, x, y, z);
function ring(r, tube, x, y, z, mat, p, axis = 'z', seg = 18) { const g = new THREE.TorusGeometry(r, tube, 5, seg); if (axis === 'x') g.rotateY(Math.PI / 2); else if (axis === 'y') g.rotateX(Math.PI / 2); return mesh(g, mat, p, x, y, z); }
function frame(w, h, t, d, x, y, z, mat, p) { bx(w, t, d, x, y + h / 2, z, mat, p); bx(w, t, d, x, y - h / 2, z, mat, p); bx(t, h, d, x - w / 2, y, z, mat, p); bx(t, h, d, x + w / 2, y, z, mat, p); }
function star(n, r1, r2) { const s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = i % 2 === 0 ? r1 : r2; if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return new THREE.ShapeGeometry(s); }
export function makeFlash(parent, x, y, z, scale) {
  const fm = makeInkMaterial({ ink: INK.ORANGE, fill: true, side: THREE.DoubleSide }); const g = new THREE.Group();
  g.add(new THREE.Mesh(star(7, 0.16, 0.06), fm)); const s2 = new THREE.Mesh(star(5, 0.11, 0.04), fm); s2.rotation.y = Math.PI / 2; g.add(s2);
  const s3 = new THREE.Mesh(star(5, 0.1, 0.04), fm); s3.rotation.x = Math.PI / 2; g.add(s3);
  g.position.set(x, y, z); g.scale.setScalar(scale); g.visible = false; parent.add(g); return g;
}
const marker = (p, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); p.add(o); return o; };

// a gloved fist (palm, knuckles, thumb) and a sleeved forearm heading back to the shoulder.
// Returned as one group, so reload animations move the whole hand.
const _Y = new THREE.Vector3(0, 1, 0);
export function glove(glv, sleeve, parent, x, y, z, dir = [0.4, -0.5, 1], len = 0.42, opts = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  const palm = sph(1, 0, 0, 0, glv, g, 10); palm.scale.set(0.052, 0.058, 0.064);
  for (let i = 0; i < 4; i++) { const k = sph(0.019, opts.left ? 0.03 : -0.03, 0.034 - i * 0.022, -0.035, glv, g, 7); k.scale.set(1.1, 0.9, 1); }
  const th = cyl(0.014, 0.05, opts.left ? -0.04 : 0.04, 0.03, -0.01, glv, g, 'y', 7); th.rotation.z = opts.left ? -0.7 : 0.7;
  const d = new THREE.Vector3(...dir).normalize();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.04, len, 9), sleeve); arm.position.copy(d).multiplyScalar(len / 2 + 0.03); arm.quaternion.setFromUnitVectors(_Y, d); g.add(arm);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 9), glv); cuff.position.copy(d).multiplyScalar(0.06); cuff.quaternion.copy(arm.quaternion); g.add(cuff);
  return g;
}

// ---------------- M4-style carbine ----------------
export function buildRifle(w) {
  const g = w.root, M = w.mat, D = w.dark, R = w.red, GL = w.glove;
  // receivers, flat-top rail, magwell
  bx(0.074, 0.068, 0.44, 0, 0.034, 0.03, M, g); bx(0.066, 0.07, 0.3, 0, -0.033, 0.06, M, g); bx(0.072, 0.075, 0.11, 0, -0.068, -0.05, M, g);
  bx(0.05, 0.014, 0.44, 0, 0.075, 0.03, D, g); for (let i = 0; i < 13; i++) bx(0.058, 0.009, 0.015, 0, 0.0865, -0.17 + i * 0.033, D, g);
  bx(0.004, 0.026, 0.085, 0.039, 0.03, 0.0, D, g); bx(0.004, 0.012, 0.03, 0.039, 0.003, 0.05, D, g);            // ejection port, bolt release
  cyl(0.012, 0.045, 0.043, 0.046, 0.15, D, g, 'z'); bx(0.05, 0.016, 0.05, 0, 0.071, 0.27, D, g); bx(0.088, 0.013, 0.018, 0, 0.071, 0.29, D, g);   // forward assist, charging handle
  // trigger group and grip
  bx(0.016, 0.01, 0.13, 0, -0.104, 0.075, D, g); bx(0.016, 0.04, 0.012, 0, -0.084, 0.012, D, g); bx(0.009, 0.034, 0.012, 0, -0.08, 0.08, D, g, 0.35);
  bx(0.054, 0.17, 0.068, 0, -0.14, 0.17, M, g, 0.33); for (let i = 0; i < 3; i++) bx(0.056, 0.006, 0.05, 0, -0.1 - i * 0.04, 0.155 + i * 0.013, D, g, 0.33);
  // buffer tube and collapsible stock
  cyl(0.021, 0.3, 0, 0.015, 0.37, D, g); bx(0.058, 0.11, 0.22, 0, -0.008, 0.53, M, g); bx(0.05, 0.048, 0.2, 0, 0.052, 0.52, M, g, -0.08); bx(0.064, 0.15, 0.03, 0, -0.02, 0.648, D, g);
  bx(0.06, 0.02, 0.18, 0, -0.07, 0.53, D, g, 0.12);
  // free-float handguard with rail and M-LOK slots
  bx(0.078, 0.082, 0.52, 0, 0.03, -0.46, M, g); bx(0.05, 0.014, 0.52, 0, 0.077, -0.46, D, g); for (let i = 0; i < 15; i++) bx(0.058, 0.009, 0.015, 0, 0.0885, -0.7 + i * 0.034, D, g);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) bx(0.004, 0.02, 0.055, s * 0.0395, 0.03, -0.66 + i * 0.1, D, g);
  for (let i = 0; i < 5; i++) bx(0.03, 0.004, 0.055, 0, -0.0115, -0.66 + i * 0.1, D, g);
  // barrel, gas block, A2 flash hider
  cyl(0.013, 0.3, 0, 0.03, -0.87, D, g); bx(0.03, 0.03, 0.035, 0, 0.03, -0.75, D, g); cyl(0.019, 0.085, 0, 0.03, -1.04, D, g, 'z', 10);
  for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i - 1) * 0.9; bx(0.004, 0.004, 0.05, Math.cos(a) * 0.0195, 0.03 - Math.sin(a) * 0.0195, -1.05, M, g); }
  // vertical foregrip
  cyl(0.021, 0.13, 0, -0.072, -0.42, M, g, 'y'); for (let i = 0; i < 3; i++) ring(0.022, 0.003, 0, -0.04 - i * 0.03, -0.42, D, g, 'y', 12);
  // curved magazine
  const mag = new THREE.Group(); mag.position.set(0, -0.1, -0.05); g.add(mag);
  bx(0.054, 0.1, 0.082, 0, -0.03, 0, M, mag, 0.06); bx(0.054, 0.1, 0.082, 0, -0.12, -0.014, M, mag, 0.2); bx(0.054, 0.09, 0.082, 0, -0.205, -0.04, M, mag, 0.34);
  bx(0.06, 0.02, 0.094, 0, -0.255, -0.06, D, mag, 0.36); for (let i = 0; i < 3; i++) bx(0.056, 0.004, 0.06, 0, -0.06 - i * 0.07, -0.004 - i * 0.015, D, mag, 0.1 + i * 0.12);
  w.magMesh = mag; w.magY = -0.1;
  // holographic sight: a window on a battery housing, a ring-and-dot reticle in the glass
  bx(0.066, 0.03, 0.16, 0, 0.096, -0.03, M, g); bx(0.006, 0.012, 0.03, 0.035, 0.098, -0.02, D, g); bx(0.006, 0.012, 0.03, 0.035, 0.098, 0.015, D, g);
  frame(0.074, 0.06, 0.009, 0.11, 0, 0.13, -0.06, M, g);
  sph(0.0014, 0, 0.13, -0.05, R, g, 6); ring(0.0085, 0.0006, 0, 0.13, -0.05, R, g, 'z', 20);
  // hands: right on the grip, left on the foregrip
  w.handR = glove(GL, M, g, 0.02, -0.16, 0.18, [0.5, -0.6, 1], 0.42);
  w.handL = glove(GL, M, g, -0.01, -0.12, -0.42, [-0.35, -0.9, 0.9], 0.5, { left: true }); w.handLPos = w.handL.position.clone();
  w.muzzle = marker(g, 0, 0.03, -1.09); w.ejectPt = marker(g, 0.06, 0.03, 0.0); w.flash = makeFlash(g, 0, 0.03, -1.09, 1);
  mergeStatic(g, new Set([mag, w.handL, w.handR, w.flash]));
}

// ---------------- pump shotgun ----------------
export function buildShotgun(w) {
  const g = w.root, M = w.mat, D = w.dark, R = w.red, GL = w.glove; const W = w.wood = makeInkMaterial({ ink: INK.ORANGE }); const B = makeInkMaterial({ ink: INK.ORANGE, fill: true });
  // receiver with a rounded top, ejection port, side-saddle of spare shells
  bx(0.074, 0.1, 0.3, 0, 0.005, 0.06, M, g); cyl(0.036, 0.3, 0, 0.034, 0.06, M, g, 'z', 14); bx(0.004, 0.034, 0.11, 0.0375, 0.02, 0.03, D, g);
  bx(0.006, 0.055, 0.17, -0.04, 0.0, 0.06, D, g);
  for (let i = 0; i < 4; i++) { cyl(0.011, 0.062, -0.054, -0.006, 0.0 + i * 0.036, R, g, 'y', 9); cyl(0.0118, 0.014, -0.054, 0.03, 0.0 + i * 0.036, B, g, 'y', 9); }
  // barrel with a vent rib and bead, magazine tube and clamp
  cyl(0.023, 0.9, 0, 0.045, -0.58, D, g, 'z', 14); bx(0.012, 0.007, 0.88, 0, 0.0715, -0.58, D, g); for (let i = 0; i < 9; i++) bx(0.006, 0.006, 0.008, 0, 0.066, -0.17 - i * 0.1, D, g);
  sph(0.008, 0, 0.082, -1.02, R, g, 8);
  cyl(0.019, 0.64, 0, -0.018, -0.45, D, g); cyl(0.024, 0.05, 0, -0.018, -0.79, D, g); bx(0.03, 0.07, 0.02, 0, 0.014, -0.75, D, g);
  // the pump: a grooved wooden fore-end on two action bars
  const fe = new THREE.Group(); fe.position.set(0, 0, -0.44); g.add(fe);
  cyl(0.038, 0.26, 0, -0.012, 0, W, fe, 'z', 14); for (let i = 0; i < 8; i++) ring(0.039, 0.0035, 0, -0.012, -0.105 + i * 0.03, D, fe, 'z', 16);
  bx(0.006, 0.012, 0.34, 0.026, -0.02, 0.2, D, fe); bx(0.006, 0.012, 0.34, -0.026, -0.02, 0.2, D, fe);
  w.foreEnd = fe; w.foreEndZ = -0.44;
  // trigger, guard, safety
  bx(0.016, 0.01, 0.12, 0, -0.072, 0.12, D, g); bx(0.016, 0.035, 0.012, 0, -0.056, 0.062, D, g); bx(0.009, 0.03, 0.01, 0, -0.05, 0.13, D, g, 0.3); cyl(0.006, 0.08, 0, -0.03, 0.17, D, g, 'x', 8);
  // wooden stock: wrist, body, comb, recoil pad
  bx(0.052, 0.09, 0.16, 0, -0.045, 0.27, W, g, 0.32); bx(0.058, 0.13, 0.3, 0, -0.065, 0.45, W, g, 0.12); bx(0.05, 0.03, 0.26, 0, 0.0, 0.45, W, g, 0.06); bx(0.062, 0.16, 0.035, 0, -0.085, 0.612, D, g, 0.12);
  for (let i = 0; i < 4; i++) bx(0.06, 0.004, 0.12, 0, -0.05 - i * 0.025, 0.48, D, g, 0.12);
  w.handR = glove(GL, M, g, 0.02, -0.13, 0.22, [0.5, -0.6, 1], 0.42);
  w.handL = glove(GL, M, g, -0.01, -0.07, -0.44, [-0.35, -0.9, 0.9], 0.5, { left: true }); w.handLPos = w.handL.position.clone(); w.handL.userData.foreEnd = true;
  w.muzzle = marker(g, 0, 0.045, -1.06); w.ejectPt = marker(g, 0.06, 0.025, 0.04); w.flash = makeFlash(g, 0, 0.045, -1.06, 1);
  mergeStatic(g, new Set([fe, w.handL, w.handR, w.flash]));
}

// ---------------- bolt-action sniper ----------------
export function buildSniper(w) {
  const g = w.root, M = w.mat, D = w.dark, GL = w.glove; const lens = makeInkMaterial({ ink: INK.BLUE, fill: true });
  // round action, bolt (moves), chassis and forend
  cyl(0.036, 0.34, 0, 0.03, 0.06, M, g, 'z', 14);
  const bolt = new THREE.Group(); bolt.position.set(0, 0.03, 0.17); g.add(bolt);
  cyl(0.026, 0.1, 0, 0, 0.03, D, bolt, 'z', 10); cyl(0.007, 0.08, 0.042, 0, 0, D, bolt, 'x', 8); sph(0.021, 0.085, -0.008, 0.005, D, bolt, 10);
  w.boltH = bolt; w.boltZ = 0.17;
  bx(0.074, 0.07, 0.5, 0, -0.03, -0.02, M, g); bx(0.07, 0.075, 0.48, 0, -0.005, -0.5, M, g); bx(0.04, 0.012, 0.46, 0, 0.038, -0.5, D, g);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) bx(0.004, 0.03, 0.07, s * 0.0355, -0.005, -0.66 + i * 0.1, D, g);
  // fluted barrel and a ported muzzle brake
  cyl(0.02, 0.78, 0, 0.03, -0.92, D, g, 'z', 14); for (const a of [0.4, 1.2, 1.95, 2.75]) bx(0.003, 0.004, 0.52, Math.cos(a) * 0.0205, 0.03 + Math.sin(a) * 0.0205, -0.98, M, g, 0, 0, a);
  bx(0.05, 0.045, 0.14, 0, 0.03, -1.37, D, g); for (let i = 0; i < 3; i++) bx(0.052, 0.028, 0.012, 0, 0.03, -1.33 - i * 0.035, M, g); bx(0.054, 0.05, 0.012, 0, 0.03, -1.445, D, g);
  // detachable magazine
  const mag = new THREE.Group(); mag.position.set(0, -0.08, -0.05); g.add(mag); bx(0.05, 0.12, 0.13, 0, -0.04, 0, M, mag); bx(0.054, 0.02, 0.135, 0, -0.105, 0, D, mag); bx(0.052, 0.004, 0.1, 0, -0.02, 0, D, mag);
  w.magMesh = mag; w.magY = -0.08;
  // trigger guard, grip, skeleton stock with cheek riser and monopod
  bx(0.016, 0.01, 0.12, 0, -0.095, 0.12, D, g); bx(0.009, 0.03, 0.01, 0, -0.075, 0.13, D, g, 0.3);
  bx(0.05, 0.15, 0.065, 0, -0.13, 0.21, M, g, 0.22);
  bx(0.048, 0.04, 0.36, 0, 0.005, 0.42, M, g); bx(0.05, 0.05, 0.16, 0, 0.055, 0.42, M, g); cyl(0.006, 0.05, 0, 0.03, 0.37, D, g, 'y', 6); cyl(0.006, 0.05, 0, 0.03, 0.47, D, g, 'y', 6);
  bx(0.04, 0.03, 0.34, 0, -0.085, 0.44, M, g, -0.18); bx(0.058, 0.2, 0.035, 0, -0.04, 0.615, D, g); cyl(0.012, 0.09, 0, -0.13, 0.56, D, g, 'y', 8);
  // scope: rail, rings, tube, objective and ocular bells, turrets
  bx(0.04, 0.02, 0.34, 0, 0.07, -0.02, D, g);
  for (const z of [-0.15, 0.08]) { ring(0.04, 0.008, 0, 0.135, z, D, g, 'z', 16); bx(0.03, 0.04, 0.03, 0, 0.092, z, D, g); }
  cyl(0.032, 0.36, 0, 0.135, -0.03, M, g, 'z', 16);
  cyl(0.032, 0.08, 0, 0.135, -0.25, M, g, 'z', 18, 0.058); cyl(0.058, 0.12, 0, 0.135, -0.35, M, g, 'z', 18); ring(0.059, 0.004, 0, 0.135, -0.37, D, g, 'z', 20);
  cyl(0.05, 0.004, 0, 0.135, -0.412, lens, g, 'z', 18);
  cyl(0.045, 0.06, 0, 0.135, 0.18, M, g, 'z', 16, 0.032); cyl(0.046, 0.1, 0, 0.135, 0.26, M, g, 'z', 16); ring(0.047, 0.004, 0, 0.135, 0.24, D, g, 'z', 18);
  cyl(0.024, 0.05, 0, 0.185, -0.03, M, g, 'y', 14); ring(0.025, 0.003, 0, 0.2, -0.03, D, g, 'y', 14);
  cyl(0.024, 0.05, 0.055, 0.135, -0.03, M, g, 'x', 14); cyl(0.026, 0.045, -0.055, 0.135, -0.03, M, g, 'x', 14);
  // folded bipod
  bx(0.04, 0.02, 0.04, 0, -0.05, -0.66, D, g); cyl(0.008, 0.26, 0.022, -0.065, -0.8, D, g, 'z', 6); cyl(0.008, 0.26, -0.022, -0.065, -0.8, D, g, 'z', 6);
  w.handR = glove(GL, M, g, 0.02, -0.16, 0.22, [0.5, -0.6, 1], 0.42);
  w.handL = glove(GL, M, g, -0.02, -0.08, -0.48, [-0.35, -0.9, 0.9], 0.5, { left: true }); w.handLPos = w.handL.position.clone();
  w.muzzle = marker(g, 0, 0.03, -1.46); w.ejectPt = marker(g, 0.06, 0.04, 0.06); w.flash = makeFlash(g, 0, 0.03, -1.46, 1);
  mergeStatic(g, new Set([bolt, mag, w.handL, w.handR, w.flash]));
}

// ---------------- katana ----------------
// blade length, base and tip widths, and how far the tip rises (sori)
export const BLADE = { L: 1.02, wB: 0.036, wT: 0.026, sori: 0.05, z0: -0.06, t: 0.0105 };
export const bladeCurve = (X) => BLADE.sori * Math.pow(X / BLADE.L, 2);
export const bladeWidth = (X) => BLADE.wB + (BLADE.wT - BLADE.wB) * (X / BLADE.L);
function bladeShape() {
  const { L } = BLADE, Xk = L - 0.075, s = new THREE.Shape();
  const ye = (X) => -bladeWidth(X) / 2 + bladeCurve(X), ys = (X) => bladeWidth(X) / 2 + bladeCurve(X);
  const tipY = ys(L) - 0.005;
  s.moveTo(0, ye(0)); for (let i = 1; i <= 24; i++) { const X = (Xk * i) / 24; s.lineTo(X, ye(X)); }
  s.quadraticCurveTo(L - 0.012, ye(Xk) + 0.004, L, tipY);          // the fukura: the curved edge of the point
  s.lineTo(Xk, ys(Xk)); for (let i = 23; i >= 0; i--) { const X = (Xk * i) / 24; s.lineTo(X, ys(X)); }
  s.closePath(); return s;
}
// a strip that follows the blade on one face: f(X) gives its centre height, th its thickness
function bladeLine(f, th, X0, X1, n = 40) {
  const s = new THREE.Shape(); s.moveTo(X0, f(X0) - th / 2);
  for (let i = 1; i <= n; i++) { const X = X0 + ((X1 - X0) * i) / n; s.lineTo(X, f(X) - th / 2); }
  for (let i = n; i >= 0; i--) { const X = X0 + ((X1 - X0) * i) / n; s.lineTo(X, f(X) + th / 2); }
  return new THREE.ShapeGeometry(s);
}
// lays a geometry drawn in (X along the blade, Y up) onto the blade: X goes to -z, Y stays up
function onBlade(geo, x) { geo.rotateY(Math.PI / 2); geo.translate(x, 0, BLADE.z0); return geo; }
export function buildKatana(k) {
  const g = k.root, M = makeInkMaterial({ ink: INK.BLUE }), D = makeInkMaterial({ ink: INK.BLACK }), GLD = makeInkMaterial({ ink: INK.ORANGE });
  const paper = makeInkMaterial({ ink: INK.BLACK, shadeScale: 0, shadeBias: 1 }), hamonM = makeInkMaterial({ ink: INK.BLACK, fill: true, side: THREE.DoubleSide }), shinM = makeInkMaterial({ ink: INK.BLUE, fill: true, side: THREE.DoubleSide });
  k.bladeMat = makeInkMaterial({ ink: INK.BLUE });
  const { L, t } = BLADE;
  const bg = new THREE.ExtrudeGeometry(bladeShape(), { depth: t, bevelEnabled: false, curveSegments: 8 }); bg.rotateY(Math.PI / 2); bg.translate(-t / 2, 0, BLADE.z0);
  k.blade = new THREE.Mesh(bg, k.bladeMat); g.add(k.blade);
  // hamon (the wavy temper line) and shinogi (the ridge) on both faces
  const face = t / 2 + 0.0006;
  for (const sd of [-1, 1]) {
    const hm = new THREE.Mesh(onBlade(bladeLine((X) => -bladeWidth(X) / 2 + bladeCurve(X) + bladeWidth(X) * 0.3 + 0.0028 * Math.sin(X * 46) + 0.0012 * Math.sin(X * 131), 0.0024, 0.03, L - 0.08), sd * face), hamonM); g.add(hm);
    const sh = new THREE.Mesh(onBlade(bladeLine((X) => bladeWidth(X) / 2 + bladeCurve(X) - bladeWidth(X) * 0.3, 0.0014, 0.02, L - 0.075, 24), sd * face), shinM); g.add(sh);
  }
  // habaki (brass collar), seppa, tsuba (oval guard with openings), fuchi
  bx(0.019, 0.044, 0.04, 0, 0.0, -0.058, GLD, g);
  cyl(0.03, 0.004, 0, 0, -0.034, GLD, g, 'z', 16); cyl(0.03, 0.004, 0, 0, -0.008, GLD, g, 'z', 16);
  const ts = cyl(0.07, 0.011, 0, 0, -0.021, D, g, 'z', 26); ts.scale.set(1, 0.88, 1);
  ring(0.056, 0.0035, 0, 0, -0.027, GLD, g, 'z', 26).scale.set(1, 0.88, 1); ring(0.056, 0.0035, 0, 0, -0.015, GLD, g, 'z', 26).scale.set(1, 0.88, 1);
  for (const sx of [-1, 1]) cyl(0.011, 0.0125, sx * 0.036, 0, -0.021, paper, g, 'z', 10).scale.set(0.7, 1.3, 1);
  const fu = cyl(0.021, 0.022, 0, 0, 0.006, GLD, g, 'z', 14); fu.scale.set(1, 1.28, 1);
  // tsuka: an oval core under a diamond silk wrap, menuki, and the kashira cap
  const core = cyl(0.0175, 0.26, 0, 0, 0.145, D, g, 'z', 12); core.scale.set(1, 1.28, 1);
  for (let i = 0; i < 9; i++) {
    const z = 0.03 + i * 0.026;
    for (const sd of [-1, 1]) {
      bx(0.003, 0.05, 0.007, sd * 0.0178, 0, z, M, g, 0.62); bx(0.003, 0.05, 0.007, sd * 0.0178, 0, z, M, g, -0.62);
      if (i < 8) bx(0.002, 0.012, 0.012, sd * 0.018, 0, z + 0.013, paper, g, Math.PI / 4);
    }
    bx(0.04, 0.003, 0.009, 0, 0.0225, z, M, g); bx(0.04, 0.003, 0.009, 0, -0.0225, z, M, g);
  }
  for (const sd of [-1, 1]) { const mn = sph(1, sd * 0.0195, 0, 0.13, GLD, g, 8); mn.scale.set(0.006, 0.008, 0.02); }
  const ka = cyl(0.02, 0.022, 0, 0, 0.285, D, g, 'z', 14); ka.scale.set(1, 1.28, 1); ring(0.02, 0.003, 0, 0, 0.276, GLD, g, 'z', 14).scale.set(1, 1.28, 1);
  // fists wrapped round the handle (the arms are drawn from the shoulders each frame)
  const GL = makeInkMaterial({ ink: INK.BLACK });
  k.fistR = new THREE.Group(); k.fistR.position.set(0, 0, 0.055); g.add(k.fistR); const pr = sph(1, 0, 0, 0, GL, k.fistR, 10); pr.scale.set(0.046, 0.06, 0.05); for (let i = 0; i < 4; i++) sph(0.017, 0.022, -0.03, -0.02 + i * 0.014, GL, k.fistR, 7);
  k.fistL = new THREE.Group(); k.fistL.position.set(0, 0, 0.2); g.add(k.fistL); const pl = sph(1, 0, 0, 0, GL, k.fistL, 10); pl.scale.set(0.046, 0.06, 0.05); for (let i = 0; i < 4; i++) sph(0.017, -0.022, -0.03, -0.02 + i * 0.014, GL, k.fistL, 7);
  k.gloveMat = GL;
  // points along the blade, for sparks, glints and the slash trail
  k.tip = marker(g, 0, bladeCurve(L) + 0.008, BLADE.z0 - L); k.mid = marker(g, 0, bladeCurve(L / 2), BLADE.z0 - L / 2);
  mergeStatic(g, new Set([k.blade, k.fistR, k.fistL]));
}
// blood streaks on the flat of the blade, following its curve and width
export function bladeSmears(k, mat) {
  const spec = [[-0.34, 0.30, 0.00, 1], [-0.70, 0.26, 0.18, -1], [-0.95, 0.17, 0.40, 1], [-0.52, 0.22, 0.58, -1], [-0.20, 0.20, 0.74, 1], [-0.84, 0.20, 0.88, -1]];
  const out = [];
  for (let i = 0; i < spec.length; i++) {
    const [zc, len, at, side] = spec[i]; const X = -zc + BLADE.z0, BH = (bladeWidth(X) / 2) * 0.9, yc = bladeCurve(X);
    const sh = new THREE.Shape(); const n = 12; sh.moveTo(-len / 2, -BH);
    for (let q = 0; q <= n; q++) { const u = q / n, x = -len / 2 + len * u, taper = Math.sin(Math.PI * Math.min(1, u * 1.15)); sh.lineTo(x, -BH + BH * 2 * (0.3 + 0.7 * taper * (0.55 + 0.45 * Math.abs(Math.sin(u * 7 + i * 2.1))))); }
    sh.lineTo(len / 2, -BH); sh.closePath();
    const geo = new THREE.ShapeGeometry(sh, 2); geo.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(geo, mat); m.position.set(side * (BLADE.t / 2 + 0.0011), yc, zc); m.rotation.x = Math.atan(2 * BLADE.sori * X / (BLADE.L * BLADE.L)); m.visible = false; k.root.add(m);
    out.push({ mesh: m, at, base: len, side });
  }
  return out;
}
