// The death cutscene. Time drops to a crawl, the camera leaves your eyes and pulls back over the
// doodle you were as it goes down, then swings round to circle whoever did it. Letterbox bars,
// an ink splat, ERASED stamped across the page, a red ring drawn round the killer, and an ink
// wipe into the results. Online it is the short version that plays while you wait to respawn.
import * as THREE from 'three';
import { makeInkMaterial, INK } from './render.js';
import { buildHumanoid, keepSet } from './enemies.js';
import { mergeStatic } from './geocache.js';
import { startDeath, updateDeath } from './gore.js';
import { rand, clamp } from './util.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _look = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const easeOut = (t) => 1 - Math.pow(1 - t, 3), easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// a ragged ink blot, different every time
function blot(n = 22, r = 100, jag = 0.35) {
  let d = ''; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, rr = r * (1 - jag / 2 + Math.random() * jag) * (i % 3 === 0 ? 1.18 : 1); d += (i ? 'L' : 'M') + (Math.cos(a) * rr).toFixed(1) + ' ' + (Math.sin(a) * rr).toFixed(1); }
  return d + 'Z';
}
function drops(k = 14, rMin = 120, rMax = 230) { let s = ''; for (let i = 0; i < k; i++) { const a = Math.random() * Math.PI * 2, r = rand(rMin, rMax), s2 = rand(4, 16); s += `<circle cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="${s2.toFixed(1)}"/>`; } return s; }
const WORDS = ['ERASED', 'ERASED', 'SCRIBBLED OUT', 'CROSSED OUT', 'TORN OUT'];

export class DeathCam {
  constructor(ctx, hud) { this.ctx = ctx; this.hud = hud; this.active = false; this.el = null; this.corpse = null; this.t = 0; }
  get timeScale() { const t = this.t; return t < 0.14 ? 0.04 : t < 1.15 ? 0.28 : Math.min(1, 0.28 + (t - 1.15) * 1.4); }
  // o: { online, dur, killer: { center: Vector3, name } | null, dir (Vector3, the killing blow), big (bool), line (subtitle) }
  start(o) {
    this.stop(true);
    const ctx = this.ctx, P = ctx.player, cam = ctx.camera;
    this.o = o; this.active = true; this.t = 0; this.done = false; this.wiped = false; this.ended = false; this.dur = o.dur ?? 2.75;
    this.eye0 = cam.position.clone(); this.fwd0 = P.forward.clone(); this.fov0 = cam.fov;
    // your own doodle, left where you fell
    const mat = makeInkMaterial({ ink: INK.BLUE, shadeScale: 0, shadeBias: 1 }), solid = makeInkMaterial({ ink: INK.BLACK, fill: true, side: THREE.DoubleSide });
    const T = { scale: 1, weapon: P.weapon.kind === 'katana' ? 'blade' : P.weapon.kind === 'sniper' ? 'sniper' : P.weapon.kind === 'shotgun' ? 'shotgun' : 'rifle', hat: 'band', build: { bodyW: 1, headS: 1, limbR: 0.033 } };
    const m = buildHumanoid(mat, solid, T); mergeStatic(m.root, keepSet(m));
    const pos = P.body.pos.clone(); const yaw = P.yaw + Math.PI; m.root.position.copy(pos); m.root.rotation.y = yaw; ctx.scene.add(m.root);
    this.corpse = { root: m.root, J: m.J, parts: m.parts, yaw, T: { ink: INK.BLUE, scale: 1 }, mat };
    const dir = o.dir ? o.dir.clone() : P.forward.clone().negate(); dir.y = 0; if (dir.lengthSq() < 1e-4) dir.copy(P.forward).negate(); dir.normalize();
    startDeath(this.corpse, o.big ? 'blown' : 'crumple', dir, o.big ? { speed: 6, up: 3 } : { twitch: 0.6 });
    ctx.effects.blood(P.center, dir, 1.6, { ink: INK.RED }); ctx.effects.bloodPool(pos, 1.5, INK.RED);
    // the camera pulls back away from the killer, on the opposite side of the body
    const away = o.killer ? _v.subVectors(pos, o.killer.center).setY(0) : _v.copy(P.forward).negate().setY(0); if (away.lengthSq() < 1e-4) away.set(0, 0, 1); away.normalize();
    this.away = away.clone(); this.side = Math.random() < 0.5 ? -1 : 1;
    P.rig.visible = false;
    this._overlay();
  }
  _overlay() {
    const o = this.o, k = o.killer; const word = o.online ? 'ERASED' : WORDS[(Math.random() * WORDS.length) | 0];
    const el = document.createElement('div'); el.className = 'dc' + (o.online ? ' short' : '');
    el.innerHTML = `<div class="dc-vig"></div><div class="dc-lines"></div><div class="dc-bars"><i></i><i></i></div>
      <svg class="dc-splat" viewBox="-260 -260 520 520"><path d="${blot(26, 150, 0.4)}"/><path class="s2" d="${blot(18, 95, 0.5)}"/><g>${drops()}</g></svg>
      <div class="dc-word"><b data-w="${esc(word)}">${esc(word)}</b><em>${esc(o.line || '')}</em></div>
      ${k ? `<div class="dc-kill" id="dcKill"><svg viewBox="-60 -60 120 120"><path d="M 46 -8 C 50 26 22 50 -6 48 C -38 46 -52 18 -48 -10 C -44 -38 -14 -52 14 -46 C 34 -41 48 -24 44 -2" /></svg><div class="dc-tag"><small>${o.online ? 'erased by' : 'got you'}</small><b>${esc(k.name)}</b></div></div>` : ''}
      ${o.online ? '' : '<div class="dc-skip">click or press any key to skip</div>'}
      <div class="dc-wipe"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0 H92 L97 6 L91 13 L98 21 L93 30 L99 38 L92 47 L97 55 L91 64 L98 72 L93 81 L99 90 L94 100 H0 Z"/></svg></div>`;
    (this.hud.root || document.body).appendChild(el); this.el = el;
    void el.offsetWidth; el.classList.add('on');
    this.kEl = el.querySelector('#dcKill');
  }
  skip() { if (this.o.online || this.t >= this.dur - 0.5) return; this.t = this.dur - 0.5; }
  update(dt) {
    if (!this.active) return;
    this.t += dt; const t = this.t, o = this.o, ctx = this.ctx, cam = ctx.camera;
    const inp = ctx.input; if (!o.online && t > 0.6 && (inp.pressed('confirm') || inp.pressed('jump') || inp.pressed('fire'))) this.skip();
    if (this.corpse) updateDeath(this.corpse, dt * this.timeScale, ctx.world, ctx.effects);
    if (this.el) {
      if (t > 0.42) this.el.classList.add('word');
      if (t > 1.0 && o.killer) this.el.classList.add('killer');
      if (!o.online && t > this.dur - 0.5) this.el.classList.add('wipe');
    }
    if (!this.done && !o.online && t >= this.dur) this.done = true;
    if (this.ended) return;
    // ---- camera ----
    const C = this.corpse ? this.corpse.J.torso.getWorldPosition(_v2) : this.eye0;
    const u = easeOut(clamp(t / 1.5, 0, 1));
    const ang = this.side * (0.25 + 0.75 * u), dist = 0.4 + 3.1 * u, h = 1.2 + 1.3 * u;
    const ax = this.away; const cx = ax.x * Math.cos(ang) - ax.z * Math.sin(ang), cz = ax.x * Math.sin(ang) + ax.z * Math.cos(ang);
    const want = _v.set(C.x + cx * dist, C.y + h, C.z + cz * dist);
    // never through a wall: stop short of anything between the body and the camera
    const d = want.clone().sub(C); const L = d.length(); d.divideScalar(L); const hit = ctx.world.raycast(C, d, L + 0.3); if (hit) want.copy(C).addScaledVector(d, Math.max(0.6, hit.dist - 0.35));
    const lift = clamp(t / 0.35, 0, 1); cam.position.lerpVectors(this.eye0, want, easeInOut(lift));
    _look.copy(this.eye0).addScaledVector(this.fwd0, 3).lerp(C, easeInOut(lift));
    // then frame the killer too
    if (o.killer) { const k = clamp((t - 0.95) / 0.75, 0, 1); if (k > 0) { const kc = o.killer.center; _look.lerp(_v.copy(C).lerp(kc, 0.5), easeInOut(k) * 0.85); } }
    // handheld wobble
    cam.position.x += Math.sin(t * 2.3) * 0.03; cam.position.y += Math.sin(t * 1.7 + 1) * 0.025;
    cam.up.set(0, 1, 0); cam.lookAt(_look); cam.rotateZ(Math.sin(t * 0.9) * 0.03 + this.side * 0.04 * (1 - u));
    const fov = 72 - 14 * u; if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    // the ring follows the killer on screen
    if (this.kEl && o.killer) {
      cam.updateMatrixWorld(); _v.copy(o.killer.center); _v.y += 0.4; _v.project(cam); const on = _v.z < 1 && Math.abs(_v.x) < 1.2 && Math.abs(_v.y) < 1.2;
      this.kEl.style.opacity = on ? '' : '0'; this.kEl.style.left = ((_v.x * 0.5 + 0.5) * 100).toFixed(2) + '%'; this.kEl.style.top = ((-_v.y * 0.5 + 0.5) * 100).toFixed(2) + '%';
    }
  }
  // after the results screen is up: the wipe slides off it, then everything goes
  reveal() {
    this.ended = true; if (this.corpse) { this.ctx.scene.remove(this.corpse.root); this.corpse = null; }
    if (!this.el) { this.stop(true); return; }
    const el = this.el; el.classList.add('reveal'); this.el = null; this.active = false;
    setTimeout(() => el.remove(), 900);
  }
  stop(silent = false) {
    if (this.corpse) { this.ctx.scene.remove(this.corpse.root); this.corpse = null; }
    if (this.el) { const el = this.el; this.el = null; if (silent) el.remove(); else { el.classList.add('fade'); setTimeout(() => el.remove(), 400); } }
    this.active = false; this.ended = true; this.kEl = null;
  }
}
