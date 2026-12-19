// First-person view models + firing logic: rifle, shotgun, revolver (hitscan) and katana.
import * as THREE from 'three';
import { makeInkMaterial, setInk, INK } from './render.js';
import { SEE_THROUGH } from './physics.js';
import { rand, clamp, damp, lerp, Spring3, TAU } from './util.js';
import { audio } from './audio.js';
import { buildRifle, buildShotgun, buildSniper, buildKatana, bladeSmears, makeFlash as makeFlash2 } from './gunmodels.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function bx(w, h, d, x, y, z, mat, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; }
function cyl(r, h, x, y, z, mat, parent, axis = 'z', seg = 8) { const g = new THREE.CylinderGeometry(r, r, h, seg); if (axis === 'z') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateZ(Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); parent.add(m); return m; }
function sph(r, x, y, z, mat, parent, seg = 8) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat); m.position.set(x, y, z); parent.add(m); return m; }
function star(n = 7, r1 = 0.16, r2 = 0.06) { const s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = i % 2 === 0 ? r1 : r2; if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return new THREE.ShapeGeometry(s); }
function frame(w, h, t, d, x, y, z, mat, parent) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); bx(w, t, d, 0, h / 2, 0, mat, g); bx(w, t, d, 0, -h / 2, 0, mat, g); bx(t, h, d, -w / 2, 0, 0, mat, g); bx(t, h, d, w / 2, 0, 0, mat, g); return g; }
// doodle fist + forearm heading back toward the shoulder
function hand(mat, x, y, z, parent, dir = [0.4, -0.5, 1], len = 0.42) {
  sph(0.062, x, y, z, mat, parent); const d = new THREE.Vector3(...dir).normalize();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, len, 7), mat); arm.position.set(x + d.x * len / 2, y + d.y * len / 2, z + d.z * len / 2);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); parent.add(arm); return arm;
}
function makeFlash(parent, x, y, z, scale) {
  const fm = makeInkMaterial({ ink: INK.ORANGE, fill: true, side: THREE.DoubleSide }); const g = new THREE.Group();
  g.add(new THREE.Mesh(star(7, 0.16, 0.06), fm)); const s2 = new THREE.Mesh(star(5, 0.11, 0.04), fm); s2.rotation.y = Math.PI / 2; g.add(s2);
  const s3 = new THREE.Mesh(star(5, 0.1, 0.04), fm); s3.rotation.x = Math.PI / 2; g.add(s3);
  g.position.set(x, y, z); g.scale.setScalar(scale); g.visible = false; parent.add(g); return g;
}

class ViewModel {
  constructor(ctx) {
    this.ctx = ctx; this.root = new THREE.Group(); this.scale = 0.46; this.root.scale.setScalar(this.scale); this.root.visible = false;
    this.basePos = new THREE.Vector3(0.2, -0.17, -0.36); this.baseRot = new THREE.Vector3(0, 0, 0);
    this.aimPos = new THREE.Vector3(0, -0.13, -0.3); this.adsFov = 60; this.isGun = false;
    this.recoil = new Spring3(260, 18); this.recoilRot = new Spring3(220, 16);
    this.swayPos = new THREE.Vector3(); this.swayRot = new THREE.Vector3();
    this.aimAmt = 0; this.sprintAmt = 0; this.equipT = 0;
  }
  setSight(x, y, z, dist) { this.aimPos.set(-x * this.scale, -y * this.scale, -z * this.scale - dist); }
  equip() { this.equipT = 0; this.root.visible = true; }
  unequip() { this.root.visible = false; }
  animate(dt, st) {
    const lx = clamp(st.lookDelta.x, -0.12, 0.12), ly = clamp(st.lookDelta.y, -0.12, 0.12);
    this.aimAmt = damp(this.aimAmt, st.aim ? 1 : 0, 14, dt); const ia = 1 - this.aimAmt;
    this.swayPos.x = damp(this.swayPos.x, lx * 0.5 * (0.3 + 0.7 * ia), 10, dt); this.swayPos.y = damp(this.swayPos.y, ly * 0.35 * (0.3 + 0.7 * ia), 10, dt);
    this.swayRot.y = damp(this.swayRot.y, lx * 1.4 * ia, 10, dt); this.swayRot.x = damp(this.swayRot.x, ly * 0.9 * ia, 10, dt);
    this.swayRot.z = damp(this.swayRot.z, (-lx * 1.8 - st.strafe * 0.06) * ia, 8, dt);
    const bobX = Math.sin(st.bobPhase) * 0.013 * st.bobAmt * (0.15 + 0.85 * ia), bobY = Math.abs(Math.cos(st.bobPhase)) * 0.013 * st.bobAmt * (0.15 + 0.85 * ia);
    this.sprintAmt = damp(this.sprintAmt, st.sprinting && !st.aim ? 1 : 0, 8, dt);
    this.recoil.update(dt); this.recoilRot.update(dt);
    this.equipT = Math.min(1, this.equipT + dt * 3.2); const eq = 1 - easeOut(this.equipT);
    const p = this.root.position, r = this.root.rotation; const rk = this.recoil.value, rr = this.recoilRot.value; const ads = this.aimAmt;
    p.copy(this.basePos).lerp(this.aimPos, ads);
    p.x += this.swayPos.x + bobX + rk.x * (0.3 + 0.7 * ia) + this.sprintAmt * 0.06;
    p.y += this.swayPos.y + bobY + rk.y * (0.3 + 0.7 * ia) - eq * 0.32 - st.landDip * 0.35 * ia - this.sprintAmt * 0.09;
    p.z += rk.z + this.sprintAmt * 0.05;
    r.set(this.baseRot.x * ia + this.swayRot.x + rr.x - eq * 0.9 + this.sprintAmt * 0.4 + st.landDip * 0.5 * ia,
      this.baseRot.y * ia + this.swayRot.y + rr.y * (0.4 + 0.6 * ia) - this.sprintAmt * 0.55,
      this.baseRot.z * ia + this.swayRot.z + rr.z * (0.3 + 0.7 * ia) + this.sprintAmt * 0.18 + st.slideTilt * 0.4 * ia);
    // once you are properly behind a scope, the gun itself would just block the sight picture
    if (this.scope) this.root.visible = this.aimAmt < 0.8;
    this.update(dt, st);
  }
}

const GUNS = {
  rifle: { name: 'Rifle', hint: 'Full auto · put the red dot on them', kind: 'rifle', magSize: 35, reserve: 175, maxReserve: 350, interval: 1 / 11, damage: 24, headMul: 2.6, pellets: 1, spread: 0.016, adsSpread: 0.0034, spreadKick: 0.009, spreadMax: 0.075, adsFov: 58, sight: [0, 0.13, -0.05, 0.3], camKick: [0.009, 0.0034], modelKick: [0.25, 0.3, 2.4, -3.2, 0.9, 1.2], fovKick: 1.2, reloadDur: 1.45, reloadType: 'mag', auto: true, falloff: null, tracer: 0.02, flashScale: 1, sound: 'shot', shell: [0.02, INK.ORANGE], moveSpread: 0.0012, pvp: [19, 1.8, null] },
  shotgun: { name: 'Shotgun', hint: 'Pump action · brutal up close', kind: 'shotgun', magSize: 6, reserve: 36, maxReserve: 72, interval: 0.78, damage: 19, headMul: 1.8, pellets: 10, spread: 0.062, adsSpread: 0.034, spreadKick: 0, spreadMax: 0.1, adsFov: 68, sight: [0, 0.082, -1.02, 0.64], camKick: [0.05, 0.012], modelKick: [0.4, 0.6, 5, -9, 2, 3], fovKick: 4, reloadDur: 0.45, reloadType: 'shells', auto: false, falloff: [11, 32, 0.22], tracer: 0.014, flashScale: 1.9, sound: 'shotgunFire', shell: [0.035, INK.RED], moveSpread: 0.0006, cycleDur: 0.45, pvp: [16, 1.6, [9, 26, 0.15]] },
  sniper: { name: 'Sniper', hint: 'Bolt action · one shot, one erase', kind: 'sniper', scope: true, magSize: 5, reserve: 25, maxReserve: 50, interval: 0.2, damage: 150, headMul: 3, pellets: 1, spread: 0.075, adsSpread: 0.0004, spreadKick: 0.05, spreadMax: 0.14, adsFov: 20, sight: [0, 0.135, 0, 0.42], camKick: [0.055, 0.008], modelKick: [0.25, 0.8, 4.5, -11, 1.2, 2], fovKick: 4.5, reloadDur: 2.1, reloadType: 'mag', auto: false, falloff: null, tracer: 0.03, flashScale: 1.7, sound: 'sniperFire', shell: [0.03, INK.ORANGE], moveSpread: 0.004, cycleDur: 0.85, pvp: [150, 1.5, null] },
  revolver: { name: 'Revolver', hint: 'Hand cannon · headshots erase', kind: 'revolver', magSize: 6, reserve: 36, maxReserve: 72, interval: 0.3, damage: 62, headMul: 3, pellets: 1, spread: 0.006, adsSpread: 0.002, spreadKick: 0.02, spreadMax: 0.06, adsFov: 52, sight: [0, 0.08, -0.34, 0.42], camKick: [0.038, 0.007], modelKick: [0.3, 0.9, 3.2, -10, 1.5, 2.5], fovKick: 2.5, reloadDur: 1.9, reloadType: 'cylinder', auto: false, falloff: null, tracer: 0.026, flashScale: 1.35, sound: 'revolver', shell: null, moveSpread: 0.0015, pvp: [52, 2.9, [9, 34, 0.42]] },
};

export class Gun extends ViewModel {
  constructor(ctx, type) {
    super(ctx); Object.assign(this, GUNS[type]); this.isGun = true; this.mag = this.magSize;
    this.fireT = 0; this.reloading = false; this.reloadT = 0; this.spreadCur = this.spread; this.flashT = 0; this.pumpT = 0; this.racked = false; this.needPump = false;
    this.mat = makeInkMaterial({ ink: INK.BLUE }); this.dark = makeInkMaterial({ ink: INK.BLACK }); this.red = makeInkMaterial({ ink: INK.RED, fill: true }); this.glove = makeInkMaterial({ ink: INK.BLACK });
    this.build(); this.setSight(...this.sight);
  }
  get spreadPx() { return 5 + this.spreadCur * 900; }
  addAmmo(n) { this.reserve = Math.min(this.reserve + n, this.maxReserve); }
  startReload() {
    if (this.reloading || this.mag >= this.magSize || this.reserve <= 0) return;
    this.reloading = true; this.reloadT = 0; this.racked = false;
    if (this.reloadType === 'shells') audio.shell(); else if (this.reloadType === 'cylinder') audio.cylinder(); else audio.reload();
  }
  update(dt, st) {
    this.fireT -= dt; if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
    // moving and flying bloom the shot; aiming down the sights steadies most of that, the scope nearly all of it
    const base = st.aim ? this.adsSpread : this.spread; let moveAdd = Math.min(st.speed, 24) * this.moveSpread + (st.grounded ? 0 : 0.01) + (st.sliding ? 0.008 : 0);
    if (st.aim) moveAdd *= this.scope ? 0.03 : 0.3;
    this.spreadCur = damp(this.spreadCur, base + moveAdd, 7, dt);
    const p = this.root.position, r = this.root.rotation;
    if (this.pumpT > 0) {
      this.pumpT -= dt; const t = 1 - this.pumpT / this.cycleDur; const s = Math.sin(Math.min(1, t * 1.15) * Math.PI);
      if (this.foreEnd) this.foreEnd.position.z = this.foreEndZ + s * 0.16;
      if (this.boltH) { const lift = clamp(s * 2.2, 0, 1), pull = clamp(s * 2.2 - 0.6, 0, 1); this.boltH.position.z = this.boltZ + pull * 0.16; this.boltH.rotation.z = lift * 1.15; }
      r.x += s * 0.12; r.z += s * 0.15; p.y -= s * 0.02;
      if (t > 0.45 && !this.pumped) { this.pumped = true; audio.pump(); this._ejectShell(); this.recoilRot.kick(-1.5, 0, 1); }
      if (this.pumpT <= 0) { this.pumped = false; this.needPump = false; if (this.foreEnd) this.foreEnd.position.z = this.foreEndZ; if (this.boltH) { this.boltH.position.z = this.boltZ; this.boltH.rotation.z = 0; } }
    }
    if (this.reloading) {
      this.reloadT += dt;
      if (this.reloadType === 'mag') {
        const t = this.reloadT / this.reloadDur;
        const tilt = Math.sin(clamp(t / 0.22, 0, 1) * Math.PI / 2) * (t < 0.82 ? 1 : clamp(1 - (t - 0.82) / 0.18, 0, 1));
        r.x += -0.3 * tilt; r.z += 0.5 * tilt; r.y += 0.25 * tilt; p.y -= 0.07 * tilt; p.x += 0.03 * tilt;
        const mt = clamp((t - 0.18) / 0.5, 0, 1); this.magMesh.position.y = this.magY - Math.sin(mt * Math.PI) * 0.3; this.magMesh.rotation.z = Math.sin(mt * Math.PI) * 0.6;
        if (t > 0.86 && !this.racked) { this.racked = true; this.recoilRot.kick(-2.5, 0, 0); this.recoil.kick(0, 0, 0.6); }
        if (this.reloadT >= this.reloadDur) { const take = Math.min(this.magSize - this.mag, this.reserve); this.mag += take; this.reserve -= take; this.reloading = false; }
        return;
      }
      if (this.reloadType === 'cylinder') {
        const t = this.reloadT / this.reloadDur; const open = t < 0.25 ? easeOut(t / 0.25) : t > 0.8 ? 1 - easeOut((t - 0.8) / 0.2) : 1;
        r.z += 0.9 * open; r.x += 0.3 * open; p.x -= 0.05 * open; p.y += 0.02 * open; this.cylGroup.rotation.z = -1.5 * open;
        if (t > 0.3 && !this.racked) { this.racked = true; for (let i = 0; i < 6; i++) this._ejectShell(0.7); audio.shell(); }
        if (this.reloadT >= this.reloadDur) { const take = Math.min(this.magSize - this.mag, this.reserve); this.mag += take; this.reserve -= take; this.reloading = false; this.cylGroup.rotation.z = 0; }
        return;
      }
      // shells: one at a time, can be interrupted by firing
      const s = Math.sin(Math.min(1, this.reloadT / this.reloadDur) * Math.PI);
      r.z += 0.35 * s; r.x += 0.15 * s; p.y -= 0.04 * s; if (this.handL) this.handL.position.set(this.handLPos.x + 0.1 * s, this.handLPos.y - 0.12 * s, this.handLPos.z + 0.55 * s);
      if (this.reloadT >= this.reloadDur) { this.mag++; this.reserve--; this.reloadT = 0; if (this.mag >= this.magSize || this.reserve <= 0) { this.reloading = false; if (this.handL) this.handL.position.copy(this.handLPos); if (this.needPump) this.pumpT = this.cycleDur; } else audio.shell(); }
    }
    if (st.reloadPressed && this.mag < this.magSize && this.reserve > 0 && !this.reloading && this.pumpT <= 0) { this.startReload(); return; }
    const wantFire = this.auto ? st.fire : st.firePressed;
    if (wantFire && this.fireT <= 0 && this.pumpT <= 0 && !st.blockFire) {
      if (this.mag <= 0) { if (st.firePressed) { audio.empty(); this.startReload(); } }
      else { if (this.reloading) { this.reloading = false; if (this.handL) this.handL.position.copy(this.handLPos); } this.fire(st); }
    }
  }
  fire(st) {
    const ctx = this.ctx, P = ctx.player; this.fireT = this.interval; this.mag--;
    const spreadNow = this.spreadCur; this.spreadCur = Math.min(this.spreadCur + this.spreadKick, this.spreadMax);
    let hits = 0;
    for (let i = 0; i < this.pellets; i++) if (this.fireRay(P.eye, P.aimDir(spreadNow))) hits++;
    if (ctx.stats) ctx.stats.shot(hits > 0);
    // fx
    this.flash.visible = true; this.flashT = 0.045; this.flash.rotation.z = rand(0, TAU); this.flash.scale.setScalar(this.flashScale * rand(0.8, 1.4));
    this.muzzle.getWorldPosition(_v); _v2.copy(P.forward);
    ctx.effects.strokeBurst(_v, INK.ORANGE, 4 + this.pellets, 6 * this.flashScale, { life: 0.08, size: 0.03, gravity: 0, drag: 8 });
    ctx.effects.smoke(_v, _v2, this.kind === 'shotgun' ? 5 : 2);
    if (this.shell && this.reloadType !== 'shells') this._ejectShell();
    if (this.cycleDur) { this.pumpT = this.cycleDur + 0.12; this.pumped = false; if (this.reloadType === 'shells') this.needPump = true; }
    const k = this.modelKick; this.recoil.kick(rand(-k[0], k[0]), rand(k[1] * 0.4, k[1]), k[2]); this.recoilRot.kick(k[3], rand(-k[4], k[4]), rand(-k[5], k[5]));
    P.recoil(this.camKick[0] * (st.aim ? 0.7 : 1) + rand(0, this.camKick[0] * 0.3), rand(-this.camKick[1], this.camKick[1])); P.kickFov(this.fovKick);
    audio[this.sound](); ctx.input.rumble(0.15 + this.fovKick * 0.08, 0.5, 40 + this.fovKick * 15); ctx.effects.shakeAmt += 0.02 + this.fovKick * 0.02;
    if (hits > 0 && this.kind === 'shotgun') ctx.game.hitstop(0.03, 0.3);
    if (this.mag === 0 && this.reloadType === 'mag') setTimeout(() => { if (this.mag === 0 && !this.reloading) this.startReload(); }, 250);
  }
  fireRay(origin, dir) {
    const ctx = this.ctx; const hitE = ctx.enemies.raycast(origin, dir, 300), hitW = ctx.world.raycast(origin, dir, 300, SEE_THROUGH); let end, hit = false;
    // other players in a versus match are targets too; the closest thing along the ray wins
    const hitP = ctx.raycastPlayers ? ctx.raycastPlayers(origin, dir, 300) : null;
    if (hitP && (!hitE || hitP.dist < hitE.dist) && (!hitW || hitP.dist < hitW.dist)) {
      end = hitP.point; const crit = hitP.part === 'head'; const pv = this.pvp || [this.damage, this.headMul, this.falloff]; let d = pv[0] * (crit ? pv[1] : 1);
      if (pv[2]) d *= clamp(1 - (hitP.dist - pv[2][0]) / (pv[2][1] - pv[2][0]), pv[2][2], 1);
      ctx.hitPlayer(hitP.player, d, { point: hitP.point, dir, part: hitP.part, source: this.kind, crit, dist: hitP.dist }); hit = true;
    } else if (hitW && hitW.box && hitW.box.data.breakable && (!hitE || hitW.dist < hitE.dist) && ctx.breakHit) {
      end = hitW.point; ctx.breakHit(hitW.box.data.breakable, this.damage, hitW.point, dir); hit = true;
    } else if (hitE && (!hitW || hitE.dist < hitW.dist)) {
      end = hitE.point; const crit = hitE.part === 'head'; let d = this.damage * (crit ? this.headMul : 1);
      if (this.falloff) d *= clamp(1 - (hitE.dist - this.falloff[0]) / (this.falloff[1] - this.falloff[0]), this.falloff[2], 1);
      ctx.enemies.damage(hitE.enemy, d, { point: hitE.point, dir, part: hitE.part, source: this.kind, crit, dist: hitE.dist }); hit = true;
      // a sniper round does not stop at one: it carries on through bodies until something solid stops it
      if (this.kind === 'sniper') {
        const wallD = hitW ? hitW.dist : 300; let from = hitE.enemy, at = hitE.point.clone(), travelled = hitE.dist, n = 0;
        while (n < 3) {
          const nx = ctx.enemies.raycast(at, dir, 300, from); if (!nx || travelled + nx.dist > wallD) break;
          travelled += nx.dist; n++; const c2 = nx.part === 'head';
          ctx.enemies.damage(nx.enemy, this.damage * (c2 ? this.headMul : 1) * Math.pow(0.85, n), { point: nx.point, dir, part: nx.part, source: this.kind, crit: c2, dist: travelled });
          if (n === 1 && ctx.hud.sfx) ctx.hud.sfx('COLLATERAL!', true);
          from = nx.enemy; at = nx.point.clone();
        }
        end = hitW ? hitW.point : origin.clone().addScaledVector(dir, 300); if (hitW) ctx.effects.bulletImpact(hitW.point, hitW.normal, INK.BLUE);
      }
    } else if (hitW) { end = hitW.point; ctx.effects.bulletImpact(hitW.point, hitW.normal, INK.BLUE); if (Math.random() < 0.25) audio.ricochet(hitW.point); }
    else end = origin.clone().addScaledVector(dir, 300);
    this.muzzle.getWorldPosition(_v); ctx.effects.tracer(_v, end, INK.BLUE, this.tracer, 0.05);
    if (ctx.onShot) ctx.onShot(end);
    return hit;
  }
  _ejectShell(spread = 1) {
    if (!this.shell) return; const P = this.ctx.player; this.ejectPt.getWorldPosition(_v);
    _v2.copy(P.right).multiplyScalar(rand(1.5, 2.5) * spread).addScaledVector(P.forward, rand(-0.5, 0.5)); _v2.y += rand(1.5, 2.8);
    this.ctx.effects.shell(_v, _v2, this.shell[1], this.shell[0]);
  }
}

export class Rifle extends Gun {
  constructor(ctx) { super(ctx, 'rifle'); }
  build() { buildRifle(this); }
}
export class Shotgun extends Gun {
  constructor(ctx) { super(ctx, 'shotgun'); this.basePos.set(0.2, -0.19, -0.34); }
  build() { buildShotgun(this); }
}
export class Revolver extends Gun {
  constructor(ctx) { super(ctx, 'revolver'); this.basePos.set(0.19, -0.2, -0.3); }
  build() {
    const g = this.root, mat = this.mat, dark = this.dark;
    bx(0.045, 0.09, 0.2, 0, 0, 0, mat, g); cyl(0.02, 0.3, 0, 0.035, -0.24, dark, g); bx(0.03, 0.03, 0.26, 0, 0.005, -0.22, mat, g);
    this.cylGroup = new THREE.Group(); this.cylGroup.position.set(0, 0.0, -0.02); g.add(this.cylGroup);
    const c = cyl(0.05, 0.11, 0, 0, 0, mat, this.cylGroup, 'z', 6); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; cyl(0.012, 0.115, Math.cos(a) * 0.032, Math.sin(a) * 0.032, 0, dark, this.cylGroup, 'z', 5); }
    const grip = bx(0.045, 0.14, 0.055, 0, -0.1, 0.07, dark, g); grip.rotation.x = 0.4; bx(0.02, 0.045, 0.035, 0, 0.05, 0.1, mat, g).rotation.x = -0.4;
    bx(0.01, 0.03, 0.02, 0, 0.075, -0.34, this.red, g); bx(0.012, 0.025, 0.015, -0.014, 0.06, 0.08, mat, g); bx(0.012, 0.025, 0.015, 0.014, 0.06, 0.08, mat, g);
    hand(mat, 0.0, -0.13, 0.08, g, [0.45, -0.55, 1]); this.handL = hand(mat, -0.05, -0.17, 0.02, g, [-0.4, -0.7, 1]); this.handLPos = this.handL.position.clone();
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.035, -0.4); g.add(this.muzzle);
    this.ejectPt = new THREE.Object3D(); this.ejectPt.position.set(-0.05, 0.02, 0); g.add(this.ejectPt);
    this.flash = makeFlash(g, 0, 0.035, -0.4, 1);
  }
}

export class Sniper extends Gun {
  constructor(ctx) { super(ctx, 'sniper'); this.basePos.set(0.21, -0.19, -0.36); }
  build() { buildSniper(this); }
}

// ---------------- katana ----------------
// Every cut is a real arc: the hands swing the sword around a point in the chest, the blade
// stays an extension of the arms with its edge leading, and the cut passes through the target
// and on into a follow-through before the guard comes back. A three-cut combo: kesa-giri (down
// across from the right shoulder), gyaku-kesa (rising back the other way), then a straight
// overhead shomen. After a perfect parry the next slash is a flat counter-cut.
const PIVOT = new THREE.Vector3(0.08, -0.28, -0.06), GRIP_R = 0.31;
const SHOULDER_R = new THREE.Vector3(0.3, -0.6, 0.16), SHOULDER_L = new THREE.Vector3(-0.22, -0.62, 0.14);
function swingDef(o) {
  const s = new THREE.Vector3(...o.s).normalize(); let axis, ang; const pivot = o.pivot ? new THREE.Vector3(...o.pivot) : null;
  if (o.e) { const e = new THREE.Vector3(...o.e).normalize(); axis = new THREE.Vector3().crossVectors(s, e).normalize(); ang = Math.acos(clamp(s.dot(e), -1, 1)); }
  else { axis = new THREE.Vector3(...o.axis).normalize(); ang = o.ang; }
  return { ...o, s, axis, ang, pivot };
}
const SWINGS = {
  kesa: swingDef({ s: [0.62, 0.74, -0.22], e: [-0.74, -0.42, -0.53], hit: 0.42, side: 1, roll: 0.45, dur: 0.36, pivot: [0.12, -0.27, -0.06] }),
  gyaku: swingDef({ s: [-0.7, -0.5, -0.4], e: [0.62, 0.7, -0.3], hit: 0.45, side: -1, roll: -0.4, dur: 0.36, pivot: [0.02, -0.29, -0.06] }),
  shomen: swingDef({ s: [0.22, 0.88, 0.1], e: [-0.12, -0.5, -0.86], hit: 0.5, side: 0, roll: 0.2, dur: 0.4, pivot: [0.2, -0.24, -0.04] }),
  counter: swingDef({ s: [0.92, 0.12, -0.2], e: [-0.85, -0.05, -0.5], hit: 0.42, side: 1, roll: 0.6, dur: 0.3, pivot: [0.06, -0.22, -0.08] }),
};
const COMBO = ['kesa', 'gyaku', 'shomen'];
// phases of a swing, as fractions of its duration
const P_WIND = 0.07, P_STRIKE = 0.36, P_HOLD = 0.52;
const D_IN = 0.33, D_OUT = 0.52, TRAIL_N = 30;
const _dir = new THREE.Vector3(), _tan = new THREE.Vector3(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _bm = new THREE.Matrix4();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _wq = new THREE.Quaternion(), _Yax = new THREE.Vector3(0, 1, 0);
function ribbon(mat) {
  const g = new THREE.BufferGeometry(); const n = TRAIL_N + 1;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); const nr = new Float32Array(n * 6); for (let i = 0; i < n * 2; i++) nr[i * 3 + 2] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
  const idx = []; for (let i = 0; i < TRAIL_N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.visible = false; return m;
}

export class Katana extends ViewModel {
  constructor(ctx) {
    super(ctx); this.name = 'Katana'; this.hint = 'Slash · hold aim to block and send bullets back'; this.kind = 'katana';
    this.basePos.set(0.25, -0.24, -0.36); this.baseRot.set(0.78, 0.22, -0.75); this.aimPos.copy(this.basePos);
    this.slashT = 0; this.slashDur = 0.36; this.combo = 0; this.comboT = 0; this.blocking = false; this.blockT = 0; this.blockAmt = 0; this.hitDone = false; this.cooldown = 0; this.damage = 75;
    this.swingKind = 'side'; this.swingDir = 1; this.def = SWINGS.kesa; this.elapsed = 0; this.counterT = 0; this.isCounter = false;
    this.fromPos = new THREE.Vector3(); this.fromQuat = new THREE.Quaternion();
    // guard: the blade comes across the body, edge out, tip angled up to catch what comes in
    this.blockPos = new THREE.Vector3(0.2, -0.11, -0.4); this.blockRot = new THREE.Vector3(0.3, 1.22, 0.62); this.deflectKick = 0;
    this.flickT = 0; this.flickDur = 0.26; this.flickDir = 1; this.flickPerfect = false; this.bloodLevel = 0; this.glintT = 0; this.bladeFlashT = 0; this.guardShake = 0; this._time = 0;
    this.build();
  }
  build() {
    buildKatana(this);
    // a four-point glint that flares on the blade on a perfect parry
    const gm = makeInkMaterial({ ink: INK.ORANGE, fill: true, side: THREE.DoubleSide });
    this.glint = new THREE.Group(); const g1 = new THREE.Mesh(star(4, 0.34, 0.05), gm); const g2 = new THREE.Mesh(star(4, 0.2, 0.04), gm); g2.rotation.z = Math.PI / 4; this.glint.add(g1, g2);
    this.glint.position.copy(this.mid.position); this.glint.visible = false; this.root.add(this.glint);
    this.smears = bladeSmears(this, makeInkMaterial({ ink: INK.RED, fill: true, side: THREE.DoubleSide }));
    // the slash trail: a solid crescent swept by the outer blade, with a dark leading rim
    this.trailMat = makeInkMaterial({ ink: INK.BLUE, fill: true, side: THREE.DoubleSide }); this.rimMat = makeInkMaterial({ ink: INK.BLACK, fill: true, side: THREE.DoubleSide });
    this.trail = ribbon(this.trailMat); this.trailRim = ribbon(this.rimMat);
    // arms from the shoulders to the fists, redrawn every frame so the hands can go anywhere
    const sleeve = makeInkMaterial({ ink: INK.BLUE, shadeScale: 0.7, shadeBias: -0.05 });
    const mkArm = () => { const g = new THREE.Group(); const a = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.042, 1, 10), sleeve); a.position.y = 0.5; g.add(a); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10), this.gloveMat); c.position.y = 0.05; g.add(c); g.visible = false; return g; };
    this.armR = mkArm(); this.armL = mkArm();
    this._added = false;
  }
  _attach() { if (this._added || !this.root.parent) return; this._added = true; this.root.parent.add(this.trail, this.trailRim, this.armR, this.armL); }
  get spreadPx() { return 4; }
  equip() { super.equip(); this._attach(); this.armR.visible = this.armL.visible = true; }
  unequip() { super.unequip(); this.trail.visible = this.trailRim.visible = false; this.armR.visible = this.armL.visible = false; if (this.glint) this.glint.visible = false; }
  startSlash(st) {
    this._attach();
    const counter = this.counterT > 0; this.isCounter = counter; this.counterT = 0;
    this.combo++; this.comboT = 0.95;
    const key = counter ? 'counter' : COMBO[(this.combo - 1) % 3]; this.def = SWINGS[key];
    this.swingKind = key === 'shomen' ? 'over' : 'side'; this.swingDir = this.def.side || 1;
    this.slashDur = this.def.dur; this.slashT = this.slashDur; this.elapsed = 0; this.hitDone = false; this.cooldown = this.slashDur * 0.6;
    this.fromPos.copy(this.root.position); this.fromQuat.copy(this.root.quaternion);
    setInk(this.trailMat, counter ? INK.ORANGE : this.bloodLevel > 0.45 ? INK.RED : INK.BLUE);
    audio.katanaSwing(); const P = this.ctx.player; P.kickFov(key === 'shomen' ? 3.5 : counter ? 5 : 2.5);
    if (counter) { P.lunge(7.5); this.ctx.hud.sfx('COUNTER!', true); this.ctx.game.hitstop(0.03, 0.3); }
    else if (st.sprinting || !st.grounded) P.lunge(5.5);
  }
  // where the blade is for a swing `def` at progress u: rig-space position and rotation
  _swingPose(def, u, pos, quat) {
    _dir.copy(def.s).applyAxisAngle(def.axis, def.ang * u);
    _tan.crossVectors(def.axis, _dir).multiplyScalar(Math.sign(def.ang)).normalize();
    _bz.copy(_dir).negate(); _by.copy(_tan).negate(); _bx.crossVectors(_by, _bz).normalize(); _by.crossVectors(_bz, _bx);
    _bm.makeBasis(_bx, _by, _bz); quat.setFromRotationMatrix(_bm); _qb.setFromAxisAngle(_dir, def.roll); quat.premultiply(_qb);
    pos.copy(def.pivot || PIVOT).addScaledVector(_dir, GRIP_R);
  }
  _trailFor(def, uTail, uHead, flare) {
    const pa = this.trail.geometry.attributes.position, pr = this.trailRim.geometry.attributes.position;
    // main swings sweep round the chest pivot; the parry flick sweeps round the grip itself
    const C = def.grip || def.pivot || PIVOT, R0 = def.grip ? 0 : GRIP_R;
    for (let i = 0; i <= TRAIL_N; i++) {
      const f = i / TRAIL_N, u = uTail + (uHead - uTail) * f;
      _dir.copy(def.s).applyAxisAngle(def.axis, def.ang * u);
      const dIn = def.dIn ?? D_IN, rOut = R0 + D_OUT + 0.035 * f * flare, rIn = R0 + D_OUT - 0.02 + (dIn - D_OUT + 0.02) * Math.pow(f, 0.65);
      _pa.copy(C).addScaledVector(_dir, rIn); _pb.copy(C).addScaledVector(_dir, rOut);
      pa.setXYZ(i * 2, _pa.x, _pa.y, _pa.z); pa.setXYZ(i * 2 + 1, _pb.x, _pb.y, _pb.z);
      _pa.copy(C).addScaledVector(_dir, rOut); _pb.copy(C).addScaledVector(_dir, rOut + 0.012 + 0.02 * f);
      pr.setXYZ(i * 2, _pa.x, _pa.y, _pa.z); pr.setXYZ(i * 2 + 1, _pb.x, _pb.y, _pb.z);
    }
    pa.needsUpdate = true; pr.needsUpdate = true; this.trail.visible = this.trailRim.visible = true;
  }
  update(dt, st) {
    this._time += dt;
    this.cooldown -= dt; this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; this.counterT = Math.max(0, this.counterT - dt); this.deflectKick = Math.max(0, this.deflectKick - dt * 6);
    this.updateBlood(dt, st);
    const wantBlock = st.aim && !st.fire && this.slashT <= 0 && this.cooldown <= 0;
    // raising the guard snaps into place: a hard stop with a little rebound, and the view braces
    if (wantBlock && !this.blocking) { this.blockT = 0; this.recoilRot.kick(3.2, -1.5, -2.2); this.recoil.kick(0.05, -0.25, -0.9); this.ctx.player.landDip.kick(-1.4); this.ctx.player.kickFov(-1.5); audio.switchWeapon(); }
    this.blocking = wantBlock; if (this.blocking) this.blockT += dt;
    this.blockAmt = damp(this.blockAmt, this.blocking ? 1 : 0, 34, dt);
    const p = this.root.position, r = this.root.rotation;
    if (this.blockAmt > 0.001) {
      const t = this.blockAmt;
      p.lerp(this.blockPos, t);
      r.x = lerp(r.x, this.blockRot.x, t); r.y = lerp(r.y, this.blockRot.y, t); r.z = lerp(r.z, this.blockRot.z, t);
      // a held guard is never perfectly still: grip tension, plus a shudder after taking a hit
      const tr = 0.0016 + this.guardShake * 0.03; p.x += Math.sin(this._time * 41) * tr * t; p.y += Math.sin(this._time * 53 + 1.3) * tr * t; r.z += Math.sin(this._time * 47) * this.guardShake * 0.12 * t;
    }
    this.guardShake = Math.max(0, this.guardShake - dt * 3.5);
    // the parry flick: the blade whips out across the round and snaps back to the guard
    let trailOn = false;
    if (this.flickT > 0) {
      this.flickT = Math.max(0, this.flickT - dt); const u = 1 - this.flickT / this.flickDur;
      const out = u < 0.38 ? Math.sin((u / 0.38) * Math.PI / 2) : Math.cos(((u - 0.38) / 0.62) * Math.PI / 2) ** 2;
      const amp = this.flickPerfect ? 1.2 : 0.6;
      this.root.updateMatrix(); _bx.setFromMatrixColumn(this.root.matrix, 0).normalize();
      _qa.setFromAxisAngle(_bx, -out * amp * 0.75); _qb.setFromAxisAngle(_Yax, this.flickDir * out * amp * 0.6); _qa.premultiply(_qb);
      this.root.quaternion.premultiply(_qa); p.x += this.flickDir * out * 0.06; p.y += out * 0.05; p.z -= out * 0.07;
      if (u < 0.55) {
        // trail: the tip's path over the last part of the flick, swept around the grip
        const def = this._flickDef; const uh = Math.min(1, u / 0.38), ut = Math.max(0, uh - 0.75);
        this._trailFor(def, ut, uh, 1.6); trailOn = true;
      }
    }
    // perfect-parry glint and blade flash
    if (this.glintT > 0) { this.glintT -= dt; const f = Math.max(0, this.glintT / 0.32); this.glint.visible = true; this.glint.scale.setScalar(Math.sin(f * Math.PI) * 1.6 + 0.05); this.glint.rotation.z += dt * 9; this.glint.rotation.y = Math.PI / 2; if (this.glintT <= 0) this.glint.visible = false; }
    if (this.bladeFlashT > 0) { this.bladeFlashT -= dt; if (this.bladeFlashT <= 0) setInk(this.bladeMat, INK.BLUE); }
    if (this.slashT > 0) {
      this.slashT -= dt; this.elapsed += dt; const t = clamp(this.elapsed / this.slashDur, 0, 1), def = this.def;
      let u;
      if (t < P_WIND) {
        u = 0; this._swingPose(def, 0, _pa, _qa); const k = easeOut(t / P_WIND);
        p.copy(this.fromPos).lerp(_pa, k); this.root.quaternion.copy(this.fromQuat).slerp(_qa, k);
      } else if (t < P_HOLD) {
        // a cut that is fastest as it starts and stops hard at the end (the wrists lock), then a held follow-through
        const x = clamp((t - P_WIND) / (P_STRIKE - P_WIND), 0, 1); u = 1 - Math.pow(1 - x, 2.3);
        if (t >= P_STRIKE) u = 1 + 0.035 * Math.sin(((t - P_STRIKE) / (P_HOLD - P_STRIKE)) * Math.PI);
        this._swingPose(def, u, _pa, _qa); p.copy(_pa); this.root.quaternion.copy(_qa);
      } else {
        u = 1; this._swingPose(def, 1, _pa, _qa); const k = easeInOut((t - P_HOLD) / (1 - P_HOLD));
        _qb.copy(this.root.quaternion); p.lerpVectors(_pa, p, k); this.root.quaternion.copy(_qa).slerp(_qb, k);
      }
      // the hit lands as the blade crosses the middle of the arc; the hitstop then freezes it there
      if (!this.hitDone && u >= def.hit) { this.hitDone = true; this.doHit(st, def, u); }
      // a jolt when it connects, on top of the arc
      p.addScaledVector(this.recoil.value, 0.35);
      if (t >= P_WIND * 0.6 && t < P_HOLD + 0.06) {
        const head = Math.min(1, u), tail = t < P_STRIKE ? Math.max(0, head - 0.42) : clamp(0.58 + (t - P_STRIKE) / (P_HOLD + 0.06 - P_STRIKE) * 0.42, 0, 1);
        if (head > tail + 0.01) { this._trailFor(def, tail, head, this.isCounter ? 1.8 : 1); trailOn = true; }
      }
      if (this.slashT <= 0) { this.elapsed = 0; this.isCounter = false; }
    } else if ((st.firePressed || (st.fire && this.combo > 0)) && this.cooldown <= 0 && !st.blockFire) this.startSlash(st);
    if (st.meleePressed && this.cooldown <= 0 && this.slashT < this.slashDur * 0.45) this.startSlash(st);
    if (!trailOn) this.trail.visible = this.trailRim.visible = false;
    this._updateArms();
  }
  _updateArms() {
    if (!this.root.visible || !this._added) { this.armR.visible = this.armL.visible = false; return; }
    this.root.updateMatrix();
    for (const [arm, fist, sh] of [[this.armR, this.fistR, SHOULDER_R], [this.armL, this.fistL, SHOULDER_L]]) {
      _pa.copy(fist.position).applyMatrix4(this.root.matrix); _pb.subVectors(sh, _pa); const len = _pb.length();
      arm.visible = true; arm.position.copy(_pa); arm.quaternion.setFromUnitVectors(_Yax, _pb.divideScalar(len)); arm.scale.set(1, len, 1);
      arm.children[1].scale.set(1, 1 / Math.max(len, 0.01), 1);
    }
  }
  doHit(st, def, u) {
    const ctx = this.ctx, P = ctx.player; const s = def.side;
    // the cut plane and the blade's direction of travel, in the world
    this.root.parent.getWorldQuaternion(_wq);
    const cutN = def.axis.clone().applyQuaternion(_wq).normalize();
    _dir.copy(def.s).applyAxisAngle(def.axis, def.ang * u); const swing = new THREE.Vector3().crossVectors(def.axis, _dir).multiplyScalar(Math.sign(def.ang)).normalize().applyQuaternion(_wq);
    const mul = this.isCounter ? 2.2 : s === 0 ? 1.25 : 1;
    const hits = ctx.enemies.inArc(P.eye, P.forward, this.isCounter ? 3.6 : 3.0, Math.cos(0.95));
    _v2.copy(swing).multiplyScalar(0.6).add(P.forward).normalize();
    let any = false;
    for (const h of hits) {
      any = true; const point = h.enemy.center.clone(); point.y += rand(-0.2, 0.4);
      ctx.enemies.damage(h.enemy, this.damage * mul, { point, dir: _v2.clone(), part: 'torso', source: 'katana', crit: false, slashDir: s, cutN, swing });
      // a clean ink line through whatever was cut, along the cut itself
      const a = point.clone().addScaledVector(swing, 1.2), b = point.clone().addScaledVector(swing, -1.2);
      ctx.effects.tracer(a, b, INK.BLACK, 0.05, 0.24); ctx.effects.tracer(a, b, this.isCounter ? INK.ORANGE : INK.RED, 0.024, 0.32);
    }
    if (ctx.playersInArc) for (const t of ctx.playersInArc(P.eye, P.forward, 3.0, Math.cos(0.95))) { any = true; ctx.hitPlayer(t, 55 * (this.isCounter ? 1.6 : 1), { point: t.center.clone(), dir: _v2.clone(), part: 'torso', source: 'katana', crit: false }); }
    if (ctx.cutRopes && ctx.cutRopes(P.eye, P.forward, 3.4)) any = true;
    if (ctx.breakablesInArc) for (const br of ctx.breakablesInArc(P.eye, P.forward, 3.2, Math.cos(1.0))) { any = true; ctx.breakHit(br, this.damage, br.pos.clone(), _v2.clone()); }
    // connecting is heavy: a hard stop, the camera rolls with the cut, the blade jolts
    if (any) { audio.katanaHit(); ctx.game.hitstop(this.isCounter ? 0.09 : s === 0 ? 0.06 : 0.05, 0.12); ctx.effects.shakeAmt += s === 0 ? 0.22 : 0.15; ctx.input.rumble(0.8, 0.5, 100); this.recoil.kick(0, 0, 1.4); this.recoilRot.kick(s === 0 ? -3 : 0, s * 2, s * 3); P.roll -= s * 0.05; if (s === 0) P.landDip.kick(-2); }
  }
  // The guard took a hit: the blade whips out across the round and comes back. A perfect parry
  // flares the blade orange, throws a glint and opens a short window for a counter-cut.
  onDeflect(perfect) {
    this.flickDir = -this.flickDir; this.flickPerfect = perfect; this.flickT = this.flickDur;
    // the flick's trail: the tip swinging round the grip from where the guard holds it
    // it turns about the grip by the same rotation update() applies: about the blade's own x and the vertical
    this.root.updateMatrix(); const tipR = _pa.copy(this.tip.position).applyMatrix4(this.root.matrix);
    const grip = this.root.position.clone(), d0 = tipR.clone().sub(grip).normalize();
    _bx.setFromMatrixColumn(this.root.matrix, 0).normalize(); const amp = perfect ? 1.2 : 0.6;
    const rv = _bx.clone().multiplyScalar(-0.75).addScaledVector(_Yax, 0.6 * this.flickDir); const ang = amp * rv.length();
    this._flickDef = { s: d0, axis: rv.normalize(), ang, roll: 0, grip, dIn: perfect ? 0.12 : 0.26 };
    if (perfect) {
      this.recoilRot.kick(-5.5, this.flickDir * 3.5, this.flickDir * 4); this.recoil.kick(this.flickDir * 0.25, 0.2, 1.6);
      this.glintT = 0.32; this.glint.visible = true; this.bladeFlashT = 0.18; setInk(this.bladeMat, INK.ORANGE); this.guardShake = 0.5; this.counterT = 0.75;
      setInk(this.trailMat, INK.ORANGE);
    } else {
      this.recoilRot.kick(3.5, this.flickDir * 1.5, this.flickDir * 2); this.recoil.kick(this.flickDir * 0.1, -0.12, 2.4); this.guardShake = 1;
      setInk(this.trailMat, INK.BLUE);
    }
  }
  // world position along the blade, for sparks that should come off the steel
  bladePoint(out) { return this.mid.getWorldPosition(out); }
  // The blade picks up ink as it kills and slowly sheds it again, so a good run shows on the steel.
  addBlood(amount) { this.bloodLevel = clamp(this.bloodLevel + amount, 0, 1); }
  updateBlood(dt, st) {
    this.bloodLevel = Math.max(0, this.bloodLevel - dt * 0.05);
    const lv = this.bloodLevel;
    for (let i = 0; i < this.smears.length; i++) {
      const sm = this.smears[i]; const on = lv > sm.at;
      sm.mesh.visible = on;
      if (on) { const f = clamp((lv - sm.at) / 0.28, 0.2, 1); sm.mesh.scale.set(1, 0.35 + 0.65 * f, 0.4 + 0.6 * f); }
    }
  }
}
