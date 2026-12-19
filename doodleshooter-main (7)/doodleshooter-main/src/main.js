// Game bootstrap: solo waves, free-for-all lobbies, checkpoints, scoring, screens and the loop.
// Online play is peer-to-peer: one player's browser hosts the lobby and keeps score, every
// player runs their own body, and each one tells the others what it did.
import * as THREE from 'three';
import { InkRenderer, INK, makeInkMaterial } from './render.js';
import { World } from './physics.js';
import { Input } from './input.js';
import { buildLevel, LEVELS } from './level.js';
import { NavGrid } from './nav.js';
import { Effects } from './effects.js';
import { EnemyManager, BOSSES } from './enemies.js';
import { Player } from './player.js';
import { RemotePlayer, encodeLocal } from './players.js';
import { Net } from './net.js';
import { HUD } from './hud.js';
import { settings as prefs, settingsPage, wireSettings as wireSettingsPage, controlsPage, wireControls, PENS } from './settings.js';
import { audio } from './audio.js';
import { rand, choose, clamp } from './util.js';
import { account } from './account.js';
import { RunStats, applyRun, newAchievements, ACH_BY_ID, levelInfo, fmt } from './stats.js';
import { MetaUI, statCard, achTile, xpBar, hm } from './meta.js';
import { icon, avatar, scribble } from './uikit.js';
import { achProgress } from './stats.js';
import { PerfGovernor, QUALITY } from './perf.js';
import { DeathCam } from './deathcam.js';

const canvas = document.getElementById('c');
const R = new InkRenderer(canvas);
const world = new World();
const knownMap = (k) => (LEVELS.some((m) => m.key === k) ? k : 'district');
let mapKey = knownMap(localStorage.getItem('doodle_map') || 'district');
let level = buildLevel(R.scene, world, mapKey, { arena: false });
let nav = new NavGrid(world, level.bounds, 1).build();
let loadedKey = mapKey, arenaLoaded = false;
audio.setTune(mapKey === 'mexico' ? 'mexico' : 'district');
// the map in play: solo uses the picked map, a match uses the host's choice; a rebuild wipes broken props
function setLevel(key, on, force = false) {
  if (!force && key === loadedKey && on === arenaLoaded) return; loadedKey = key; arenaLoaded = on;
  for (const m of level.meshes) { R.scene.remove(m); if (m.geometry) m.geometry.dispose(); if (m.traverse) m.traverse((o) => { if (o !== m && o.geometry) o.geometry.dispose(); }); }
  level.animated.length = 0; world.clear();
  level = buildLevel(R.scene, world, key, { arena: on }); nav = new NavGrid(world, level.bounds, 1).build();
  ctx.level = level; ctx.nav = nav; if (window.__game) { window.__game.level = level; window.__game.nav = nav; }
  audio.setTune(key === 'mexico' ? 'mexico' : 'district');
}
const setArena = (on) => setLevel(knownMap(net.active ? (lobby.map || mapKey) : mapKey), on);
const input = new Input(canvas);
const hud = new HUD(document.getElementById('hud'));
const effects = new Effects(R.scene, world); effects.camera = R.camera;
const ctx = { scene: R.scene, camera: R.camera, world, level, nav, input, hud, effects, audio, renderer: R };
// everything this run (or online match) does, for stats, achievements and the leaderboard
const run = ctx.stats = new RunStats(); run.active = false;

// ---------------- persistent bits ----------------
let best = Number(localStorage.getItem('doodle_best') || 0);
let musicWanted = prefs.get('music');
let checkpoint = Number(localStorage.getItem('doodle_checkpoint') || 0);
let guestName = (localStorage.getItem('doodle_name') || '').slice(0, 14) || 'doodle' + Math.floor(Math.random() * 90 + 10);
let myName = guestName;
// every option on the Settings page, applied wherever it lives (k = the one that changed, or 'all')
const XH_COLORS = { red: '#d02030', ink: '#1a30c0', black: '#2e3342', orange: '#d9820f', green: '#1f8f4e' };
let loopMode = { vsync: true, cap: 0 };
function applyPref(k = 'all') {
  const v = prefs.values, all = k === 'all', is = (...ks) => all || ks.includes(k);
  if (is('sens', 'invert', 'padSens')) { input.mouseSens = 0.0022 * v.sens / 100; input.padSensX = 3.4 * v.padSens / 100; input.padSensY = 2.6 * v.padSens / 100; input.invertY = v.invert; }
  if (is('deadzone')) input.deadzone = v.deadzone / 100;
  if (is('vibration')) input.vibration = v.vibration;
  if (is('padInvert')) input.padInvert = v.padInvert;
  if (is('binds')) input.setBindings(prefs.binds);
  if (is('fov')) player.baseFov = v.fov;
  if (is('adsSens')) player.adsMul = v.adsSens / 100;
  if (is('sprintMode')) player.sprintMode = v.sprintMode;
  if (is('bob')) player.bobScale = v.bob / 100;
  if (is('shake')) player.shakeScale = v.shake / 100;
  if (is('motion')) player.kickScale = v.motion / 100;
  if (is('hitstop')) game.hitstopMode = v.hitstop;
  if (is('quality')) perf.setPreset(v.quality);
  if (is('vsync', 'fpsCap')) { loopMode = { vsync: v.vsync !== 'off', cap: Number(v.fpsCap) || 0 }; perf.uncapped = !loopMode.vsync; }
  if (is('showFps')) hud.setFps(v.showFps ? perf.label : '');
  if (is('master', 'musicVol', 'sfxVol')) audio.setVolumes(v.master / 100, v.musicVol / 100, v.sfxVol / 100);
  if (is('music') && !all) { musicWanted = v.music; if (audio.ctx) audio.musicOn(musicWanted); }
  if (is('hudScale')) document.documentElement.style.setProperty('--hud', String(v.hudScale / 100));
  if (is('xhStyle', 'xhColor', 'xhSize')) hud.setCrosshairLook(v.xhStyle, XH_COLORS[v.xhColor] || XH_COLORS.red, v.xhSize / 100);
  if (is('killfeed')) hud.root.classList.toggle('no-killfeed', !v.killfeed);
  if (is('liveRank')) hud.root.classList.toggle('no-liverank', !v.liveRank);
  if (is('tips')) hud.tipsOff = !v.tips;
  if (is('pen')) { const p = PENS[v.pen] || PENS.blue; R.setPen(p[0], p[1], p[2]); document.documentElement.style.setProperty('--ink', p[3]); }
  if (is('paperStyle', 'margin', 'grain')) { R.setPaper(v.paperStyle, v.margin, v.grain / 100); document.documentElement.style.setProperty('--paper', v.paperStyle === 'legal' ? '#fcf2b4' : '#f6f3e6'); }
}
prefs.onChange((k) => applyPref(k));
// holds the frame rate: render resolution follows the GPU in Auto, presets pin it
const perf = new PerfGovernor(R, effects); perf.setPreset(prefs.get('quality'));
// ---------------- game state ----------------
const FFA_TARGET = 20, FFA_TIME = 600, RESPAWN = 1.6;
let matchLeft = FFA_TIME, clockT = 0, clockRunning = false;
const mmss = (t) => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const game = ctx.game = {
  state: 'start', mode: 'solo', menu: false, time: 0, hitstopT: 0, hitstopScale: 1, wave: 0, score: 0, combo: 0, comboT: 0, kills: 0, intermission: 0, queue: [], spawnT: 0, maxAlive: 6, deathT: 0,
  focus: { active: false, t: 0, chain: 0, target: null, dash: null, arm: 0, ready: false }, katanaStreak: 0, boss: null, respawnT: 0, matchT: 0, over: null, overT: 0,
  hitstop(d, s) { if (this.hitstopMode === 'off') return; if (this.hitstopMode === 'light') d *= 0.45; this.hitstopT = Math.max(this.hitstopT, d); this.hitstopScale = s; },
  addScore(pts, label) { const mult = 1 + Math.min(this.combo, 9) * 0.25; const p = Math.round(pts * mult); this.score += p; if (label) hud.kill(label, p); hud.setScore(this.score, this.combo); if (this.mode === 'solo') { run.score = this.score; run.dirty = true; } },
  onPlayerDeath() { endFocus(); onLocalDeath(); },
};
const online = () => game.mode === 'ffa';
const enemies = ctx.enemies = new EnemyManager(ctx);
const player = ctx.player = new Player(ctx);
const deathCam = new DeathCam(ctx, hud);
// who got you, for the cutscene: the doodle nearest where the last hit came from, or the player who scored it
function startDeathCam(isOnline) {
  let killer = null;
  if (isOnline) { const r = player.lastHitBy && remote.get(player.lastHitBy); if (r) killer = { center: r.center, name: r.name }; }
  else if (player.lastHitFrom) { let best = null, bd = 5; for (const e of enemies.enemies) { const d = e.center.distanceTo(player.lastHitFrom); if (d < bd) { bd = d; best = e; } } if (best) killer = { center: best.center, name: best.T.name }; }
  const dir = player.lastHitFrom ? player.center.clone().sub(player.lastHitFrom).normalize() : null;
  const line = isOnline ? '' : `wave ${game.wave} · ${fmt(game.score)} points · ${game.kills} kills`;
  deathCam.start({ online: isOnline, dur: isOnline ? 99 : 2.8, killer, dir, big: (player.lastHitAmt || 0) >= 30, line });
  hud.setGameplayVisible(false);
}
player.name = myName;
const net = new Net();
const remote = new Map();      // peer id -> RemotePlayer
const lobby = { players: new Map(), hostId: null, isPublic: true, status: '', code: '', map: null };
const scores = new Map();      // peer id -> { name, kills, deaths }
let screen = 'main';           // which start-screen panel is showing: main | online | lobby
window.__game = { ctx, game, player, enemies, nav, world, level, hud, effects, input, net, remote, lobby, scores, run, account, perf, R, deathCam };
queueMicrotask(() => { window.__game.postFx = postFx; });

// anything a bullet or a blade can hit besides enemies
ctx.targets = () => [player, ...remote.values()];
ctx.canHurt = (t) => online() && t !== player;
ctx.raycastPlayers = (o, d, maxDist) => {
  let best = null;
  for (const t of remote.values()) {
    if (!t.alive || !ctx.canHurt(t)) continue;
    for (let i = 0; i < t.hit.length; i++) {
      const c = t.hitSpheres[i], r = t.hit[i][1];
      _v.subVectors(c, o); const tca = _v.dot(d); if (tca < 0 || tca > maxDist) continue;
      const d2 = _v.lengthSq() - tca * tca; if (d2 > r * r) continue;
      const tt = tca - Math.sqrt(r * r - d2); if (tt < 0) continue;
      if (!best || tt < best.dist) best = { player: t, part: t.hit[i][0], dist: tt, point: new THREE.Vector3(o.x + d.x * tt, o.y + d.y * tt, o.z + d.z * tt) };
    }
    // a raised katana sits in front of the chest: a ray that reaches it before the body is turned aside
    if (t.blocking) {
      _bc.set(t.center.x + t.forward.x * 0.5, t.center.y + 0.3, t.center.z + t.forward.z * 0.5); const r = 0.42;
      _v.subVectors(_bc, o); const tca = _v.dot(d);
      if (tca > 0 && tca <= maxDist) { const d2 = _v.lengthSq() - tca * tca; if (d2 <= r * r) { const tt = tca - Math.sqrt(r * r - d2); if (tt >= 0 && (!best || best.player !== t || tt < best.dist)) best = { player: t, part: 'blade', dist: tt, point: new THREE.Vector3(o.x + d.x * tt, o.y + d.y * tt, o.z + d.z * tt) }; } }
    }
  }
  return best;
};
const _bc = new THREE.Vector3();
ctx.playersInArc = (pos, dir, range, cosHalf) => { const out = []; for (const t of remote.values()) { if (!t.alive || !ctx.canHurt(t)) continue; _v.subVectors(t.center, pos); const d = _v.length(); if (d > range + 0.3) continue; if (d > 0.3 && _v.normalize().dot(dir) < cosHalf) continue; if (!world.hasLineOfSight(pos, t.center)) continue; out.push(t); } return out; };
ctx.hitPlayer = (t, dmg, info) => {
  if (!ctx.canHurt(t) || !t.alive) return;
  // a raised katana facing you parries a slash outright and turns some bullets aside
  // the bullet met the blade itself: it glances off, and now and then comes straight back at you
  if (info.part === 'blade') {
    effects.strokeBurst(info.point, INK.ORANGE, 8, 6, { life: 0.22, size: 0.035 }); audio.shieldHit(t.center);
    const ret = Math.random() < 0.4;
    if (ret) {
      effects.tracer(info.point, player.eye, INK.RED, 0.03, 0.08); hud.tip('Bounced back', 0.9); input.rumble(0.5, 0.4, 90);
      player.lastHitBy = t.id; player.lastHit = { from: t.center.toArray(), crit: false, amount: dmg * 0.6, src: 'deflect' }; player.takeDamage(dmg * 0.6, t.center);
    } else hud.tip('Glanced off', 0.7);
    net.sendTo(t.id, 'parry', { ret, by: net.id });
    return;
  }
  const facing = t.blocking ? _v.subVectors(player.center, t.center).normalize().dot(t.forward) : -1;
  const frontHit = /^(head|torso|arm|fore)/.test(info.part || '');
  // a slash is only parried by a guard that just came up and faces you
  if (facing > 0.6 && frontHit && info.source === 'katana' && t.parryWindow) { effects.strokeBurst(info.point, INK.ORANGE, 10, 6, { life: 0.25, size: 0.04 }); audio.shieldHit(t.center); game.hitstop(0.08, 0.15); player.weapons[player.katanaIndex].cooldown = Math.max(player.weapons[player.katanaIndex].cooldown, 0.6); input.rumble(0.6, 0.3, 90); hud.tip('Parried', 0.9); return; }
  effects.blood(info.point, info.dir, clamp(0.4 + dmg / 80, 0.4, 1.6), { ink: INK.RED }); hud.hitmarker(false, info.crit); audio.hitEnemy(t.center); t.flash();
  net.sendTo(t.id, 'pdmg', { amount: Math.round(dmg), from: player.center.toArray().map((v) => +v.toFixed(1)), by: net.id, crit: !!info.crit, src: info.source });
  ctx.onDamage(t, info.point || t.center, dmg, !!info.crit, false);
};
// damage numbers float up from whatever you hit
ctx.onDamage = (target, p, amount, crit, kill) => { if (prefs.values.dmgNums && amount >= 1) hud.damageNumber(target, p.x, p.y, p.z, amount, crit, kill); };
const _np = new THREE.Vector3(), _npo = { x: 0, y: 0 };
const projectNum = (x, y, z) => { _np.set(x, y, z).project(R.camera); if (_np.z > 1 || _np.z < -1) return null; _npo.x = (_np.x * 0.5 + 0.5) * window.innerWidth; _npo.y = (-_np.y * 0.5 + 0.5) * window.innerHeight; return _npo; };
// ---------------- parries: the big moment ----------------
// a freeze frame, a beat of slow motion, an inverted impact frame, speed lines, shockwave rings,
// sparks off the blade, a camera kick and a KLANG. Plain blocks get a smaller version of the same.
const postFx = { impact: 0, burst: 0, lastImpact: -9 };
ctx.parryFx = (bladePt, perfect, vel = null) => {
  const P = player; const back = _pv.copy(P.forward).negate();
  // the burst sits a step in front of you, where the shot met the guard; the blade itself throws a few sparks
  const point = _pp.copy(P.eye).addScaledVector(P.forward, 1.5); point.y -= 0.12;
  if (bladePt) effects.sparks(bladePt, back, INK.ORANGE, perfect ? 8 : 4, 5);
  effects.shockwave(point, perfect ? 1 : 0.5, perfect ? INK.ORANGE : INK.BLUE);
  effects.sparks(point, back, INK.ORANGE, perfect ? 26 : 10, perfect ? 13 : 8);
  effects.strokeBurst(point, perfect ? INK.BLACK : INK.BLUE, perfect ? 14 : 6, perfect ? 8 : 5, { life: perfect ? 0.3 : 0.2, size: 0.018, drag: 4, stretch: 0.06 });
  if (perfect) effects.strokeBurst(point, INK.RED, 10, 6, { life: 0.36, size: 0.016, stretch: 0.06 });
  P.kickFov(perfect ? -8 : -3); P.roll += (Math.random() < 0.5 ? -1 : 1) * (perfect ? 0.1 : 0.04); P.landDip.kick(perfect ? -2.5 : -1.2);
  effects.shakeAmt += perfect ? 0.5 : 0.18;
  if (perfect) {
    game.hitstop(0.07, 0.05); if (!online() && game.hitstopMode !== 'off') game.parrySlow = game.hitstopMode === 'light' ? PARRY_SLOW * 0.5 : PARRY_SLOW;
    if (prefs.values.speedLines) postFx.burst = 1;
    // one impact frame at most every 0.7 s, and none when flashes are turned down
    if (!prefs.values.calm && game.time - postFx.lastImpact > 0.7) { postFx.impact = 1; postFx.lastImpact = game.time; }
    hud.sfx(choose(['KLANG!', 'SHING!', 'PARRY!', 'KA-CHING!']), true); input.rumble(1, 1, 220);
  } else {
    game.hitstop(0.03, 0.2); if (prefs.values.speedLines) postFx.burst = Math.max(postFx.burst, 0.35); hud.sfx(choose(['TINK!', 'CLANG!', 'TANG!']), false); input.rumble(0.6, 0.5, 110);
  }
};
const _pv = new THREE.Vector3(), _pp = new THREE.Vector3(), PARRY_SLOW = 0.32;
// a slash through another player's rope cuts it: their client drops the hook
const _rp = new THREE.Vector3(), _rq = new THREE.Vector3();
ctx.cutRopes = (eye, dir, range) => {
  let cut = false;
  for (const r of remote.values()) {
    if (!r.alive || !r.grappling) continue;
    _rp.set(r.body.pos.x + r.right.x * 0.35, r.body.pos.y + 1.25, r.body.pos.z + r.right.z * 0.35);
    for (let i = 0; i <= 14; i++) {
      _rq.lerpVectors(_rp, r.gPoint, i / 14).sub(eye); const t = _rq.dot(dir); if (t < 0.3 || t > range) continue;
      const lat = Math.sqrt(Math.max(0, _rq.lengthSq() - t * t)); if (lat > 0.9) continue;
      _rq.add(eye); effects.strokeBurst(_rq, INK.ORANGE, 10, 5, { life: 0.25, size: 0.035 }); net.sendTo(r.id, 'cut', {}); hud.tip('Rope cut', 0.9); cut = true; break;
    }
  }
  return cut;
};
const _v = new THREE.Vector3();
// breakable props: bullets, blades and blasts break them, and everyone in a match sees it go
ctx.breakHit = (br, dmg, point, dir) => {
  if (!br.alive) return; br.hp -= dmg;
  if (br.hp <= 0) breakProp(br, dir, true); else { effects.strokeBurst(point, br.ink, 5, 4, { life: 0.2, size: 0.03 }); audio.shieldHit(point); }
};
ctx.breakablesInArc = (pos, dir, range, cosHalf) => level.breakables.filter((br) => { if (!br.alive) return false; _v.subVectors(br.pos, pos); const d = _v.length(); return d < range + 0.5 && (d < 0.4 || _v.divideScalar(d).dot(dir) > cosHalf); });
ctx.blastBreakables = (c, R) => { for (const br of level.breakables) if (br.alive && br.pos.distanceTo(c) < R * 0.9) breakProp(br, br.pos.clone().sub(c).normalize(), true); };
function breakProp(br, dir, local, quiet = false) {
  if (!br.alive) return; br.alive = false; world.removeBox(br.box);
  const g = br.group, pos = br.pos; const d = dir && dir.lengthSq() > 0.01 ? dir.clone().normalize() : new THREE.Vector3(rand(-1, 1), 1, rand(-1, 1)).normalize();
  if (quiet) { R.scene.remove(g); return; }
  g.updateMatrixWorld(true);
  for (const child of [...g.children]) {
    child.updateWorldMatrix(true, false); R.scene.attach(child);
    const v = d.clone().multiplyScalar(rand(2, 6)); v.x += rand(-3, 3); v.z += rand(-3, 3); v.y += rand(2.5, 6.5);
    effects.debris(child, child.position, v, new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), { radius: 0.14, blood: false, life: rand(6, 9) });
  }
  R.scene.remove(g);
  const up = new THREE.Vector3(0, 1, 0);
  if (br.kind === 'pinata') {
    for (const ink of [INK.PINK, INK.ORANGE, INK.GREEN]) effects.strokeBurst(pos, ink, 16, 7, { life: 0.7, size: 0.05 });
    if (local) run.pinatas++;
    effects.explosion(pos, 2.5, INK.PINK); if (!net.active || net.isHost) for (let i = 0; i < 2; i++) spawnPickup('health', pos.clone().add(new THREE.Vector3(rand(-1.2, 1.2), 0, rand(-1.2, 1.2))));
    if (game.mode === 'solo') game.addScore(25, 'Piñata');
  } else if (br.kind === 'cactus') { effects.blood(pos, d, 1.4, { ink: INK.GREEN }); effects.bloodPool(new THREE.Vector3(pos.x, 0, pos.z), 1.1, INK.GREEN); }
  else { effects.strokeBurst(pos, br.ink, 12, 5, { life: 0.35, size: 0.04 }); effects.smoke(pos, up, 3); }
  audio.smash(pos, br.kind === 'barrel' || br.kind === 'crate' || br.kind === 'cactus');
  if (local && net.active) net.broadcast('brk', { id: br.id });
}
// every ray a gun fires this tick is sent to the others, who draw it as a tracer from the shooter's gun
const shotQueue = [];
ctx.onShot = (end) => { if (net.active && inMatch()) shotQueue.push(+end.x.toFixed(1), +end.y.toFixed(1), +end.z.toFixed(1)); };
const TRACER_THICK = { rifle: 0.02, shotgun: 0.014, sniper: 0.03 };
const _sm = new THREE.Vector3(), _se = new THREE.Vector3();

// ---------------- pickups ----------------
const pickups = []; let pickupId = 1;
const pmat = { ammo: makeInkMaterial({ ink: INK.BLUE }), health: makeInkMaterial({ ink: INK.GREEN }), cap: makeInkMaterial({ ink: INK.BLACK }), shell: makeInkMaterial({ ink: INK.ORANGE }) };
function makePickup(kind) {
  const g = new THREE.Group();
  if (kind === 'ammo') { g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.5, 10), pmat.ammo)); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 8), pmat.cap); c.position.y = 0.33; g.add(c); const l = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.02), pmat.cap); l.position.set(0, 0, 0.24); g.add(l); }
  else if (level.key === 'mexico') { const sh = new THREE.CylinderGeometry(0.42, 0.42, 0.22, 12, 1, false, 0, Math.PI); sh.rotateZ(Math.PI / 2); sh.rotateX(-Math.PI / 2); g.add(new THREE.Mesh(sh, pmat.shell)); const f = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.2), pmat.health); f.position.y = 0.02; g.add(f); const m = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.14), pmat.cap); m.position.y = 0.1; g.add(m); }
  else { g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.2), pmat.health), new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), pmat.health)); }
  return g;
}
function spawnPickup(kind, pos, id = null) {
  const m = makePickup(kind); m.position.copy(pos); m.position.y += 0.6; R.scene.add(m);
  const p = { id: id ?? pickupId++, kind, mesh: m, base: m.position.y, t: rand(0, 6), life: 45 }; pickups.push(p);
  if (net.isHost) net.send('pickup', { id: p.id, kind, pos: pos.toArray() });
  return p;
}
function removePickup(p) { R.scene.remove(p.mesh); const i = pickups.indexOf(p); if (i >= 0) pickups.splice(i, 1); }
function collectPickup(p) {
  if (p.kind === 'ammo') { player.addAmmoAll(0.4); player.grenades = Math.min(player.maxGrenades, player.grenades + 1); hud.kill('+Ammo · +Grenade', 0); } else { player.hp = Math.min(player.maxHp, player.hp + 35); hud.kill(level.key === 'mexico' ? 'Taco · +35 HP' : '+35 HP', 0); }
  audio.pickup(); effects.strokeBurst(p.mesh.position, p.kind === 'ammo' ? INK.BLUE : INK.GREEN, 12, 4, { life: 0.3 });
}
function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; p.t += dt; p.mesh.position.y = p.base + Math.sin(p.t * 2.5) * 0.12; p.mesh.rotation.y += dt * 1.8;
    if (player.alive && p.mesh.position.distanceTo(player.center) < 1.5) {
      collectPickup(p); removePickup(p);
      if (net.active) net.send(net.isHost ? 'taken' : 'take', { id: p.id });
      continue;
    }
    if (!net.active || net.isHost) { p.life -= dt; if (p.life <= 0) { removePickup(p); if (net.isHost) net.send('taken', { id: p.id }); } }
  }
}
let pickupClock = 0;
function updateArenaPickups(dt) {
  if (!net.isHost) return; pickupClock -= dt;
  if (pickupClock <= 0 && pickups.length < 10) { pickupClock = 7; spawnPickup('ammo', choose(level.pickups)); }
}

// ---------------- solo waves ----------------
const ROSTER = [
  { t: 'grunt', from: 1, w: 10 }, { t: 'rusher', from: 2, w: 6 }, { t: 'bomber', from: 3, w: 3 },
  { t: 'sniper', from: 3, w: 4 }, { t: 'flyer', from: 4, w: 4 }, { t: 'heavy', from: 5, w: 4 }, { t: 'shield', from: 6, w: 4 },
];
const MODIFIERS = [
  { name: '', apply: () => { enemies.mods.speed = 1; enemies.mods.damage = 1; } },
  { name: 'Caffeinated · they move faster', apply: () => { enemies.mods.speed = 1.35; enemies.mods.damage = 0.85; } },
  { name: 'Heavy ink · they hit harder', apply: () => { enemies.mods.speed = 0.9; enemies.mods.damage = 1.4; } },
  { name: 'Swarm · more of them, but frailer', apply: () => { enemies.mods.speed = 1.15; enemies.mods.damage = 0.9; } },
];
const tips = () => [
  `Hold <b>${hud.key('grapple')}</b> to reel in · press it again mid-swing to let go`,
  `Block with <b>${hud.key('block')}</b> and some bullets go back where they came from`,
  'Airborne kills score more · stay off the ground',
  `<b>${hud.key('grenade')}</b> throws a grenade · pickups refill them`,
  `Press <b>${hud.key('jump')}</b> again in the air to double jump`,
];
const bossFor = (n) => BOSSES[(Math.floor(n / 5) - 1) % BOSSES.length];
const enemyName = (t) => ({ boss: 'The Doodler', eraser: 'The Eraser', inkblot: 'The Inkblot' })[t] || t.toUpperCase();
function startWave(n) {
  game.wave = n; game.queue = []; game.spawnT = 2; game.intermission = 0; game.boss = null; hud.setBoss(null, null);
  if (run.active && run.mode === 'solo') { run.wave = Math.max(run.wave, n); run.dirty = true; }
  const boss = n > 0 && n % 5 === 0;
  const allowed = boss || n < 4 ? 1 : n < 6 ? 3 : MODIFIERS.length; const mod = MODIFIERS[Math.floor(Math.random() * allowed)];
  mod.apply(); enemies.mods.damage *= 1.2; hud.setModifier(mod.name);
  const swarm = mod.name.startsWith('Swarm');
  // the crowd on screen and the wave size both keep growing with the wave number
  game.maxAlive = Math.min(4 + Math.floor(n * 0.9) + (swarm ? 3 : 0), (swarm ? 22 : 18) + Math.floor(n / 3));
  let count = Math.round(Math.min(5 + n * 2.0, 32 + n) * (swarm ? 1.35 : 1));
  if (boss) { count = 7 + n; game.maxAlive += 2 + Math.floor(n / 5); game.queue.push(bossFor(n)); }
  const pool = ROSTER.filter((r) => n >= r.from).map((r) => ({ t: r.t, w: r.w * Math.min(1, 0.3 + 0.25 * (n - r.from)) }));
  const total = pool.reduce((a, r) => a + r.w, 0);
  for (let i = 0; i < count; i++) { let r = Math.random() * total, t = pool[0].t; for (const c of pool) { r -= c.w; if (r <= 0) { t = c.t; break; } } game.queue.push(t); }
  if (boss) { hud.message('Wave ' + n, enemyName(bossFor(n)) + ' approaches', 3); audio.bossRoar(player.center); }
  else hud.message('Wave ' + n, n === 1 ? 'They are crawling in off the page' : mod.name || choose(['Press harder', 'Keep doodling', 'Stay off the ground', 'Go in with the blade', 'Send the bullets back']), 2.6);
  audio.wave();
  if (n <= tips().length) hud.tip(tips()[n - 1], 7);
  player.grenades = Math.min(player.maxGrenades, player.grenades + 1);
  for (let i = 0; i < 7; i++) spawnPickup(i < 5 ? 'ammo' : 'health', choose(level.pickups));
  if (n >= 5 && n % 5 === 0 && n > checkpoint) { checkpoint = n; localStorage.setItem('doodle_checkpoint', String(n)); hud.kill('Checkpoint · wave ' + n, 0); }
}
function pickSpawn(type) {
  const spots = type === 'sniper' ? level.snipers : level.spawns; const pp = player.body.pos;
  if (type === 'flyer') { const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 10; return new THREE.Vector3(clamp(pp.x + Math.cos(a) * r, level.bounds.minX + 4, level.bounds.maxX - 4), pp.y + 12 + Math.random() * 6, clamp(pp.z + Math.sin(a) * r, level.bounds.minZ + 4, level.bounds.maxZ - 4)); }
  if (BOSSES.includes(type)) {
    const fits = (sp) => !world.overlapsAABB({ x: sp.x - 1.1, y: sp.y + 0.1, z: sp.z - 1.1 }, { x: sp.x + 1.1, y: sp.y + 5.2, z: sp.z + 1.1 });
    const open = spots.filter((sp) => fits(sp)); const far = open.filter((sp) => sp.distanceTo(pp) > 20);
    if (far.length) return choose(far).clone(); if (open.length) return choose(open).clone();
    for (let i = 0; i < 200; i++) { const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 18; const c = new THREE.Vector3(clamp(pp.x + Math.cos(a) * r, -44, 44), 0, clamp(pp.z + Math.sin(a) * r, -44, 44)); c.y = world.groundBelow(c.x, 30, c.z, 40); if (c.y > -3 && fits(c)) return c; }
    return level.playerStart.clone();
  }
  let cands = spots.filter((s) => { const d = s.distanceTo(pp); return d > 14 && d < 48; });
  if (cands.length < 2) cands = spots.filter((s) => s.distanceTo(pp) > 14);
  const hidden = cands.filter((s) => !world.hasLineOfSight(player.eye, new THREE.Vector3(s.x, s.y + 1.2, s.z)));
  return (choose(hidden.length ? hidden : cands.length ? cands : spots)).clone();
}
function updateWaves(dt) {
  if (game.intermission > 0) {
    game.intermission -= dt; hud.setTimer('Next wave in ' + Math.ceil(game.intermission) + 's');
    if (game.intermission <= 0) { hud.setTimer(''); startWave(game.wave + 1); }
    return;
  }
  if (game.queue.length && enemies.alive < game.maxAlive) {
    game.spawnT -= dt;
    if (game.spawnT <= 0) {
      game.spawnT = Math.max(0.7, 2.9 - game.wave * 0.13); const t = game.queue.shift(); const e = enemies.spawn(t, pickSpawn(t));
      if (e.T.boss) { const mul = 1 + 0.35 * Math.floor((game.wave - 5) / 15); e.hp = e.maxHp = Math.round(e.T.hp * mul); }
    }
  }
  if (!game.queue.length && enemies.alive === 0) {
    game.intermission = 8; hud.message('Wave ' + game.wave + ' cleared', 'Catch your breath · +' + 200 * game.wave, 2.5);
    game.addScore(200 * game.wave, null); audio.waveClear(); player.hp = Math.min(player.maxHp, player.hp + 40);
  }
  hud.setWave(game.wave, enemies.alive + game.queue.length);
}
// a comic stamp for the big kills: each weapon's finisher gets its own word
let stampT = -9;
const KILL_STAMP = { sliced: ['SLICED!', 'CLEAVED!', 'SHING!'], hang: ['HEADSHOT!', 'POP!'], blown: ['BLAM!', 'KA-BLAM!'], spin: ['BOOM!', 'SPUN!'] };
function killStamp(e) { const w = KILL_STAMP[e.deathKind]; if (!w || game.time - stampT < 0.7) return; stampT = game.time; hud.sfx(choose(w), e.deathKind === 'sliced' || e.deathKind === 'hang'); }
enemies.onKill = (e, info, over) => {
  killStamp(e);
  game.kills++; game.combo++; game.comboT = 3.5;
  run.kill({ source: info.source, crit: !!info.crit, air: !player.body.onGround && info.source !== 'deflect' && info.source !== 'fall', boss: e.T.boss ? e.type : null, dist: info.dist }); run.combo(game.combo);
  let label = e.T.name, pts = e.T.score;
  if (info.crit) { label = 'Headshot'; pts += 60; }
  if (info.source === 'katana') { label = over ? 'Cleaved' : 'Sliced'; pts += 50; }
  if (info.source === 'focus') { label = 'Executed'; pts += 150; }
  if (info.source === 'katana' || info.source === 'focus') { game.katanaStreak++; player.weapons[player.katanaIndex].addBlood(0.42); if (game.katanaStreak >= KATANA_CHARGE_KILLS) enterFocus(); }
  else if (info.source !== 'blast') game.katanaStreak = 0;
  if (info.source === 'deflect') { label = 'Return to sender'; pts += 120; }
  if (info.source === 'fall') label = 'Off the page';
  else if (!player.body.onGround && info.source !== 'deflect') { label += ' · airborne'; pts += 40; }
  game.addScore(pts, label); audio.kill(!!info.crit || e.T.boss);
  const r = Math.random(); if (r < 0.5) spawnPickup('ammo', e.body.pos); else if (r < 0.62) spawnPickup('health', e.body.pos);
};
enemies.onBoss = (e) => { if (!e.alive) { hud.setBoss(null, null); game.boss = null; } else { game.boss = e; hud.setBoss(e.T.name, e.hp / e.maxHp); } };
player.onThrow = (d) => { if (net.active) net.broadcast('nade', d); };

// ---------------- focus slash (solo only) ----------------
const FOCUS_TIME = 2.6, FOCUS_SCALE = 0.26, FOCUS_RANGE = 24, FOCUS_MAX_CHAIN = 2, FOCUS_ARM = 0.18, DASH_SPEED = 46, KATANA_CHARGE_KILLS = 3;
const _fv = new THREE.Vector3();
function focusCandidate() {
  let best = null, bestScore = -1;
  for (const e of enemies.enemies) {
    if (!e.alive || e.state === 'spawn') continue;
    _fv.subVectors(e.center, player.eye); const d = _fv.length(); if (d > FOCUS_RANGE || d < 0.5) continue;
    const aim = _fv.divideScalar(d).dot(player.forward); if (aim < 0.4) continue;
    if (!world.hasLineOfSight(player.eye, e.center)) continue;
    const score = aim * 3 - d / FOCUS_RANGE; if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}
function enterFocus() {
  if (online() || game.focus.chain >= FOCUS_MAX_CHAIN || !focusCandidate()) return;
  const fresh = !game.focus.active;
  game.focus.active = true; game.focus.t = FOCUS_TIME; game.focus.chain++; game.focus.arm = FOCUS_ARM; game.focus.ready = false;
  if (fresh) { audio.focusIn(); hud.tip(`<b>Focus slash ready</b> · hold ${hud.key('focus')} to dash`, 2.2); }
}
function endFocus() { if (!game.focus.active && !game.focus.dash) return; game.focus.active = false; game.focus.target = null; game.focus.chain = 0; game.focus.dash = null; game.katanaStreak = 0; player.dashLock = false; hud.setFocusMark(null); }
function startFocusDash(target) { game.focus.dash = { target, t: 0, trail: player.center.clone(), lastTrail: 0 }; player.dashLock = true; player.body.vel.set(0, 0, 0); audio.dash(); player.kickFov(5); input.rumble(0.5, 0.4, 120); hud.setFocusMark(null); }
function marchBody(b, nx, nz, dist) {
  let moved = 0;
  for (let step = Math.min(0.22, dist); moved + 1e-4 < dist;) { const s2 = Math.min(step, dist - moved); b.pos.x += nx * s2; b.pos.z += nz * s2; if (world.overlapsBody(b)) { b.pos.y += 0.65; if (world.overlapsBody(b)) { b.pos.y -= 0.65; b.pos.x -= nx * s2; b.pos.z -= nz * s2; return moved; } } moved += s2; }
  return moved;
}
function updateFocusDash(dt) {
  const d = game.focus.dash; if (!d) return true;
  const target = d.target; d.t += dt;
  if (!target.alive || d.t > 1.2) { endDash(false); return true; }
  const b = player.body; const dx = target.body.pos.x - b.pos.x, dz = target.body.pos.z - b.pos.z; const flat = Math.hypot(dx, dz); const nx = dx / (flat || 1), nz = dz / (flat || 1);
  player.yaw = Math.atan2(-dx, -dz); _fv.subVectors(target.center, player.eye); player.pitch = clamp(Math.atan2(_fv.y, Math.hypot(_fv.x, _fv.z)), -1.2, 1.2);
  const want = Math.max(0, flat - 1.1); const moved = marchBody(b, nx, nz, Math.min(DASH_SPEED * dt, want));
  const aimY = target.body.pos.y + (target.T.flying ? 0.2 : 0); const dy = aimY - b.pos.y;
  if (Math.abs(dy) > 0.05) { const y = b.pos.y; b.pos.y += clamp(dy, -DASH_SPEED * dt, DASH_SPEED * dt); if (world.overlapsBody(b)) { b.pos.y = y; d.stuckY = (d.stuckY || 0) + dt; } else d.stuckY = 0; }
  d.lastTrail += dt; if (d.lastTrail > 0.02) { d.lastTrail = 0; effects.tracer(d.trail, player.center, INK.BLUE, 0.045, 0.28); d.trail.copy(player.center); effects.strokeBurst(player.center, INK.BLUE, 2, 5, { life: 0.22, size: 0.03 }); }
  const reach = Math.hypot(flat, Math.max(0, Math.abs(dy) - 0.6));
  if (reach <= 1.5) { focusExecute(target); return true; }
  if (moved < 1e-4 && want > 0.05 && (d.stuckY || 0) > 0.08) { endDash(true); return true; }
  return false;
}
function endDash(blocked) { player.dashLock = false; game.focus.dash = null; player.body.vel.set(0, 0, 0); if (blocked) { player.weapons[player.katanaIndex].startSlash(player._weaponState(false, false, 0)); audio.katanaSwing(); hud.tip('Blocked · the dash did not connect', 1.2); } }
function focusExecute(target) {
  player.dashLock = false; game.focus.dash = null; player.body.vel.set(0, 0, 0);
  player.weapons[player.katanaIndex].startSlash(player._weaponState(false, false, 0));
  _fv.subVectors(target.center, player.eye); const dir = _fv.clone().normalize(); const chainBefore = game.focus.chain;
  enemies.damage(target, 100000, { point: target.center.clone(), dir, part: 'head', source: 'focus', crit: true });
  audio.focusSlash(); game.hitstop(0.1, 0.08); effects.shakeAmt += 0.35; input.rumble(0.9, 0.7, 140); player.kickFov(6); player.hp = Math.min(player.maxHp, player.hp + 6);
  if (game.focus.chain === chainBefore) game.focus.t = Math.min(game.focus.t, 0.35);
  game.focus.target = null; hud.setFocusMark(null);
}
function updateFocus(dt) {
  const f = game.focus; if (!f.active) return;
  if (f.dash) { updateFocusDash(dt); return; }
  f.t -= dt; f.arm -= dt; if (f.t <= 0 || !player.alive) { endFocus(); return; }
  const combo = (input.down('aim') && input.down('fire')) || input.down('dash'); if (!combo) f.ready = true;
  const target = focusCandidate(); f.target = target;
  if (!target) { hud.setFocusMark(null); return; }
  _fv.copy(target.center).project(R.camera);
  if (_fv.z < 1) hud.setFocusMark((_fv.x * 0.5 + 0.5) * window.innerWidth, (-_fv.y * 0.5 + 0.5) * window.innerHeight); else hud.setFocusMark(null);
  if (combo && f.ready && f.arm <= 0) { input.consume('fire'); startFocusDash(target); }
}

// ---------------- free for all: spawning, death, scoring ----------------
const HOW = { rifle: 'rifle', shotgun: 'shotgun', sniper: 'sniper', katana: 'katana', grenade: 'grenade', deflect: 'their own bullet' };
const howWord = (src) => HOW[src] || null;
const spawnSpots = () => (level.arenaSpawns && level.arenaSpawns.length ? level.arenaSpawns : level.spawns);
function arenaSpawn() {
  const spots = spawnSpots(); const others = [...remote.values()].filter((r) => r.alive && r.root && r.root.visible);
  const scored = spots.map((s) => ({ s, d: others.reduce((a, r) => Math.min(a, r.body.pos.distanceTo(s)), 999) }));
  scored.sort((a, b) => b.d - a.d);
  return choose(scored.slice(0, Math.min(3, scored.length))).s.clone();
}
// a spot for a late joiner: the one farthest from everybody already in the match
function farthestSpawnIndex() {
  const spots = spawnSpots(); const bodies = [player, ...remote.values()].filter((r) => r.alive); let best = 0, bd = -1;
  spots.forEach((s, i) => { const d = bodies.reduce((a, r) => Math.min(a, r.body.pos.distanceTo(s)), 999); if (d > bd) { bd = d; best = i; } });
  return best;
}
function onLocalDeath() {
  if (!online()) { game.state = 'dying'; game.deathT = 0; startDeathCam(false); return; }
  const killer = player.lastHitBy || null; const h = player.lastHit || {};
  const dir = h.from ? player.center.clone().sub(new THREE.Vector3().fromArray(h.from)).normalize().toArray().map((v) => +v.toFixed(2)) : null;
  const how = killer ? howWord(h.src) : null;
  net.broadcast('pdead', { killer, dir, over: !!(h.crit || h.amount >= 90 || h.src === 'katana'), how, crit: !!h.crit, src: killer ? (h.src || null) : null });
  run.death();
  if (net.isHost) tallyDeath(net.id, killer);
  game.respawnT = RESPAWN; game.state = 'dying'; game.deathT = 0; startDeathCam(true);
  const kn = killer && scores.get(killer) ? scores.get(killer).name : null;
  hud.kill(kn ? 'Erased by ' + esc(kn) + (how ? ' · ' + how + (h.crit ? ' headshot' : '') : '') : 'Erased', 0);
}
function respawnLocal() {
  deathCam.stop(); hud.setGameplayVisible(true);
  player.reset(arenaSpawn()); player.name = myName; player.lastHitBy = null; player.lastHit = null; game.state = 'play'; player.shieldT = 2; hud.tip('Spawn shield · 2s', 1.6);
  effects.strokeBurst(player.center, INK.BLUE, 24, 6, { life: 0.5, size: 0.03 }); audio.spawn(player.center);
}
function tallyDeath(victim, killer) {
  const v = scores.get(victim); if (v) v.deaths++;
  if (killer && killer !== victim) { const k = scores.get(killer); if (k) k.kills++; }
  sendScores(); checkWin();
}
function sendScores() { const rows = [...scores.entries()].map(([id, s]) => ({ id, ...s })); net.send('score', rows); applyScores(rows); }
function applyScores(rows) { scores.clear(); for (const r of rows) scores.set(r.id, { name: r.name, kills: r.kills, deaths: r.deaths }); refreshScoreHud(); }
function sortedScores() { return [...scores.entries()].sort((a, b) => b[1].kills - a[1].kills || a[1].deaths - b[1].deaths); }
function refreshScoreHud() {
  if (!online()) return;
  const rows = sortedScores(); const top = rows.slice(0, 3); const myIdx = rows.findIndex(([id]) => id === net.id);
  if (myIdx >= 3) top.push(rows[myIdx]);
  hud.setPvpScore(top.map(([id, sc]) => `<div class="row${id === net.id ? ' me' : ''}"><span class="rank">${rows.findIndex(([x]) => x === id) + 1}.</span><span>${esc(sc.name)}${id === net.id ? ' (you)' : ''}</span><b>${sc.kills}</b></div>`).join('') + `<div class="target">first to ${FFA_TARGET}</div>`);
  hud.setModifier('');
  if (!hud.el.board.hidden) hud.setBoard(boardHTML());
}
function boardHTML(title = 'Free for all') {
  const rows = sortedScores();
  return `<h3>${title}</h3>${rows.map(([id, s]) => `<div class="${id === net.id ? 'me' : ''}"><span>${esc(s.name)}${id === net.id ? ' (you)' : ''}</span><span>${s.kills} K · ${s.deaths} D</span></div>`).join('')}<div class="foot">First to ${FFA_TARGET} · ${mmss(matchLeft)} left · lobby ${String(net.aliasCode || net.code || '').replace(/-\d+$/, '')}</div>`;
}
function checkWin() {
  if (!net.isHost || !online() || game.over) return;
  let winner = null;
  for (const [id, s] of scores) if (s.kills >= FFA_TARGET) winner = { id, name: s.name };
  if (winner) { net.send('end', winner); endMatch(winner); }
}
function endMatch(winner) {
  deathCam.stop(true);
  if (game.over) return;
  if (run.active && run.mode === 'ffa') { run.won = winner.id === net.id; run.finished = true; finishRun('match'); }
  game.over = winner; game.overT = 0; game.state = 'over'; endFocus(); input.exitLock(); hud.setBoard(null);
  const title = winner.id === net.id ? 'You win' : esc(winner.name || 'Someone') + ' wins';
  hud.setGameplayVisible(false); hud.showScreen(`<div class="endtop"><h1>${title}</h1>${scribble(360)}</div><div class="scoreboard">${sortedScores().map(([id, s], i) => `<div class="${id === net.id ? 'me' : ''}"><span class="pl"><em>${i === 0 ? icon('crown') : i + 1}</em>${avatar(s.name, 30)}<span>${esc(s.name)}</span></span><span>${s.kills} K · ${s.deaths} D</span></div>`).join('')}</div><div class="matchsum" id="matchsum"></div><div class="go" id="overGo">Back to the lobby in a moment…</div>`);
  if (lastResult && lastResult.mode === 'ffa') fillMatchSummary(lastResult);
}

// ---------------- networking ----------------
function addRemote(id, name) {
  if (remote.has(id)) { const r = remote.get(id); r.name = name; return r; }
  const rp = new RemotePlayer(ctx, id, name, 0, INK.RED);
  rp.onDamage = (t, amount, fromPos) => { if (!ctx.canHurt(t) || !t.alive) return; hud.hitmarker(false, false); net.sendTo(t.id, 'pdmg', { amount: Math.round(amount), from: fromPos ? fromPos.toArray().map((v) => +v.toFixed(1)) : null, by: net.id, src: 'grenade' }); };
  remote.set(id, rp); return rp;
}
function removeRemote(id) { const r = remote.get(id); if (r) { r.dispose(); remote.delete(id); } lobby.players.delete(id); scores.delete(id); }
function lobbyRows() { return [...lobby.players.entries()].map(([id, p]) => ({ id, name: p.name })); }
function broadcastLobby() { net.send('lobby', { players: lobbyRows(), hostId: net.id, isPublic: lobby.isPublic, map: lobby.map || mapKey, shown: net.aliasCode || net.code }); renderLobby(); }
const inMatch = () => ['play', 'dying', 'over'].includes(game.state);
net.onPeerLeave = (id) => { const nm = (lobby.players.get(id) || {}).name; removeRemote(id); broadcastLobby(); if (inMatch()) { hud.kill(esc(nm || 'Someone') + ' left', 0); sendScores(); } };
net.onDisconnect = () => { if (lobby.order && lobby.order.some((id) => id !== lobby.hostId)) migrateHost(); else leaveOnline('The host left the lobby'); };
// ---- host transfer: when the host goes, the earliest-joined player left takes over on a generation
// code (the old code is slow to free up on the signalling server); everyone else rejoins there
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let migrating = false;
async function migrateHost() { if (migrating) return; migrating = true; try { await _migrateHost(); } finally { migrating = false; } }
async function _migrateHost() {
  const oldHost = lobby.hostId, myId = net.id; const gen = (lobby.gen || 0) + 1; lobby.gen = gen;
  const base = (lobby.code || net.code || '').replace(/-\d+$/, ''); const code = base + '-' + gen;
  const roster = (lobby.order || []).filter((id) => id !== oldHost && lobby.players.has(id)); if (!roster.length || !base) { leaveOnline('The host left the lobby'); return; }
  const successor = roster[0]; const wasInMatch = inMatch();
  if (oldHost) { const r = remote.get(oldHost); if (r) r.dispose(); remote.delete(oldHost); lobby.players.delete(oldHost); scores.delete(oldHost); }
  hud.message('The host left', successor === myId ? 'You are the host now' : 'Moving to the new host…', 2.6);
  if (successor === myId) {
    let ok = false;
    for (let tries = 0; tries < 2 && !ok; tries++) { try { await net.host({ isPublic: lobby.isPublic, code }); ok = true; } catch (e) { await sleep(800); } }
    if (!ok) { leaveOnline('Could not take over the lobby'); return; }
    const mine = lobby.players.get(myId) || { name: myName }; lobby.players.delete(myId); lobby.players.set(net.id, mine);
    const ms = scores.get(myId); scores.delete(myId); if (ms) scores.set(net.id, ms);
    lobby.hostId = net.id; lobby.code = code; lobby.order = [net.id, ...roster.filter((id) => id !== myId)]; net.accepting = true; game.clockStarted = clockRunning || matchLeft < FFA_TIME;
    net.onAlias = () => { broadcastLobby(); hud.kill('Lobby code ' + base + ' restored', 0); }; net.claimAlias(base);
    if (game.state === 'over') { /* the results stay up; the host timer now runs here */ } else if (wasInMatch) { if (game.state !== 'play' && game.state !== 'dying') game.state = 'play'; refreshScoreHud(); } else { game.state = 'lobby'; screen = 'lobby'; showStart(); }
    broadcastLobby();
  } else {
    await sleep(1200);
    const deadline = performance.now() + 20000; let joined = false;
    while (!joined && performance.now() < deadline) { try { await net.join(code, { name: myName, prev: myId }); joined = true; } catch (e) { await sleep(1200); } }
    if (!joined) { leaveOnline('The host left and the match was lost'); return; }
    lobby.code = code; if (!wasInMatch) { game.state = 'lobby'; screen = 'lobby'; showStart(); }
  }
}
net.on('refused', (d) => leaveOnline(d.reason));
net.hostName = myName;
net.onPeerJoin = (from, meta) => {
  const name = String(meta && meta.name || 'doodle').slice(0, 14);
  if (meta && meta.prev && meta.prev !== from) { const sc = scores.get(meta.prev); if (sc) { scores.delete(meta.prev); scores.set(from, sc); } const r = remote.get(meta.prev); if (r) r.dispose(); remote.delete(meta.prev); lobby.players.delete(meta.prev); if (lobby.order) lobby.order = lobby.order.filter((id) => id !== meta.prev); }
  lobby.players.set(from, { name }); addRemote(from, name); broadcastLobby();
  if (game.state === 'play' || game.state === 'dying') { if (!scores.has(from)) scores.set(from, { name, kills: 0, deaths: 0 }); net.sendTo(from, 'start', { late: true, spawn: farthestSpawnIndex(), map: lobby.map || mapKey, broken: level.breakables.filter((b) => !b.alive).map((b) => b.id) }); sendScores(); hud.kill(esc(name) + ' joined', 0); }
};
net.on('lobby', (d) => {
  lobby.hostId = d.hostId; lobby.isPublic = !!d.isPublic; lobby.code = net.code; lobby.shown = d.shown || net.code; if (d.map) lobby.map = knownMap(d.map); lobby.order = d.players.map((p) => p.id); lobby.players.clear();
  for (const p of d.players) lobby.players.set(p.id, { name: p.name });
  for (const p of d.players) if (p.id !== net.id) addRemote(p.id, p.name);
  for (const id of [...remote.keys()]) if (!lobby.players.has(id)) removeRemote(id);
  if (inMatch()) { for (const p of d.players) if (!scores.has(p.id)) scores.set(p.id, { name: p.name, kills: 0, deaths: 0 }); refreshScoreHud(); }
  renderLobby();
});
net.on('leave', (d) => { const nm = (lobby.players.get(d.id) || {}).name; removeRemote(d.id); if (inMatch()) hud.kill(esc(nm || 'Someone') + ' left', 0); renderLobby(); });
net.on('start', (d) => { if (net.isHost) return; if (d.map) lobby.map = knownMap(d.map); startMatch(!!d.late, d.spawns ? d.spawns[net.id] : d.spawn); if (d.broken) for (const id of d.broken) { const br = level.breakables[id]; if (br) breakProp(br, null, false, true); } });
net.on('startreq', () => { if (net.isHost && game.state === 'lobby') hostStart(); });
net.on('end', (d) => endMatch(d));
net.on('backtolobby', () => { if (!net.isHost) toLobbyScreen(); });
net.on('pickup', (d) => { if (!net.isHost) spawnPickup(d.kind, new THREE.Vector3().fromArray(d.pos), d.id); });
net.on('taken', (d) => { const p = pickups.find((x) => x.id === d.id); if (p) removePickup(p); });
net.on('take', (d) => { if (!net.isHost) return; const p = pickups.find((x) => x.id === d.id); if (p) { removePickup(p); net.send('taken', { id: d.id }); } });
net.on('ps', (d, from) => { const r = remote.get(from); if (r) { r.push(d, performance.now() / 1000); r.lastSeen = performance.now(); } });
net.on('pdmg', (d) => {
  if (!player.alive || game.state !== 'play' || player.shieldT > 0) return; player.lastHitBy = d.by || null; player.lastHit = { from: d.from || null, crit: !!d.crit, amount: d.amount, src: d.src };
  player.takeDamage(d.amount, d.from ? new THREE.Vector3().fromArray(d.from) : null);
});
net.on('pdead', (d, from) => {
  const r = remote.get(from); const vn = esc(r ? r.name : 'someone'); const kn = d.killer && scores.get(d.killer) ? scores.get(d.killer).name : null;
  if (r) { r.ragdoll(d.dir ? new THREE.Vector3().fromArray(d.dir) : null, !!d.over); audio.enemyDie(r.center); }
  const how = d.how ? ' · ' + esc(d.how) + (d.crit ? ' headshot' : '') : '';
  if (d.killer === net.id) { game.kills++; game.addScore(100, 'Erased ' + vn + how); audio.kill(true); run.kill({ source: d.src === 'grenade' ? 'blast' : d.src, crit: !!d.crit }); }
  else hud.kill(kn ? esc(kn) + ' erased ' + vn + how : vn + ' fell off the page', 0);
  if (net.isHost) tallyDeath(from, d.killer);
});
net.on('nade', (d) => player.throwGrenade(d));
net.on('brk', (d) => { const br = level.breakables[d.id]; if (br) breakProp(br, null, false); });
net.on('parry', (d) => { audio.shieldHit(player.center); if (player.weapon.onDeflect) player.weapon.onDeflect(!!d.ret); ctx.parryFx(player.weapon.bladePoint ? player.weapon.bladePoint(new THREE.Vector3()) : player.eye.clone().addScaledVector(player.forward, 0.6), !!d.ret); hud.kill(d.ret ? 'Return to sender' : 'Glanced off', d.ret ? 25 : 0); });
net.on('shots', (d, from) => {
  const r = remote.get(from); if (!r || !r.root || !r.alive) return;
  _sm.set(r.body.pos.x + r.right.x * 0.3 + r.forward.x * 0.8, r.body.pos.y + 1.35 + r.forward.y * 0.8, r.body.pos.z + r.right.z * 0.3 + r.forward.z * 0.8);
  const th = TRACER_THICK[d.k] || 0.02; const e = d.e || [];
  for (let i = 0; i + 2 < e.length; i += 3) { _se.set(e[i], e[i + 1], e[i + 2]); effects.tracer(_sm, _se, INK.BLUE, th, 0.06); }
  r.flash(); audio.remoteShot(d.k, _sm);
});
net.on('cut', () => { if (player.grapple.state !== 'idle') { player.detachGrapple(false); effects.strokeBurst(player.center, INK.ORANGE, 8, 4, { life: 0.25, size: 0.03 }); hud.tip('Your rope was cut', 1.3); input.rumble(0.5, 0.3, 80); } });
net.on('score', (rows) => { if (!net.isHost) applyScores(rows); });
net.on('fell', (d, from) => { if (!net.isHost) return; const sc = scores.get(from); if (sc) { sc.kills = Math.max(0, sc.kills - 1); sendScores(); net.send('feed', { text: sc.name + ' fell off the page · -1' }); hud.kill(esc(sc.name) + ' fell off the page · -1', 0); } });
net.on('feed', (d) => hud.kill(esc(String(d.text || '')), 0));
player.onFall = () => {
  if (!online() || !inMatch()) return;
  hud.kill('Off the page · -1 kill', 0);
  if (net.isHost) { const sc = scores.get(net.id); if (sc) { sc.kills = Math.max(0, sc.kills - 1); sendScores(); net.send('feed', { text: sc.name + ' fell off the page · -1' }); } }
  else net.send('fell', {});
};
net.on('clock', (d) => { if (!net.isHost) { matchLeft = d.left; clockRunning = !!d.on; } });

// ---- idle players: a warning, then out; a lobby with nobody active in it shuts down ----
const IDLE_FLAG = 30, IDLE_MATCH = 150, IDLE_LOBBY = 300, IDLE_WARN = 20;
let idleWarned = false, idleCheckT = 0;
function idleUpdate(dt) {
  if (!net.active) { idleWarned = false; return; }
  idleCheckT -= dt; if (idleCheckT > 0) return; idleCheckT = 1;
  const limit = inMatch() ? IDLE_MATCH : IDLE_LOBBY; const idle = input.idleSeconds;
  const othersActive = [...remote.values()].some((r) => !r.idle);
  // a host that still has active players stays; kicking it would end their match
  const canDrop = !net.isHost || !othersActive;
  if (idle > limit - IDLE_WARN && !idleWarned && canDrop) { idleWarned = true; hud.message('Still there?', 'Move, or you will be kicked for idling', 3); audio.empty(); }
  if (idle <= limit - IDLE_WARN) idleWarned = false;
  if (idle > limit && canDrop) { const back = net.isHost ? null : String(net.aliasCode || net.code || '').replace(/-\d+$/, ''); leaveOnline(net.isHost ? 'Lobby closed: everyone was idle' : 'Kicked for idling'); lobby.rejoinCode = back; if (back) showStart(); return; }
  // the host also clears out a client that has sat idle past the limit, in case its tab cannot do it itself
  if (net.isHost) for (const [id, r] of remote) if (r.idle && r.idleSince && performance.now() / 1000 - r.idleSince > limit - IDLE_FLAG + 15) { net.sendTo(id, 'kick', { reason: 'Kicked for idling' }); const c = net.conns.get(id); setTimeout(() => { try { c && c.close(); } catch (e) { /* ignore */ } }, 500); }
}
net.on('kick', (d) => { const back = String(net.aliasCode || net.code || '').replace(/-\d+$/, ''); leaveOnline(String(d && d.reason || 'Kicked').slice(0, 80)); lobby.rejoinCode = back; if (back) showStart(); });
let syncTick = 0, sendT = 0;
function netUpdate(dt) {
  idleUpdate(dt);
  if (!net.active) return; const now = performance.now() / 1000; syncTick++;
  for (const r of remote.values()) r.update(dt, now);
  // a connection that died without saying so leaves a figure standing around: drop anyone silent too long
  if (inMatch() && !migrating) for (const [id, r] of remote) { if (r.lastSeen && performance.now() - r.lastSeen > 9000) { if (!net.isHost && id === net.hostId) { net.leave(); migrateHost(); break; } const nm = r.name; removeRemote(id); hud.kill(esc(nm) + ' lost connection', 0); if (net.isHost) { const c = net.conns.get(id); if (c) { try { c.close(); } catch (e) { /* ignore */ } net.conns.delete(id); } net.send('leave', { id }); broadcastLobby(); sendScores(); } } }
  // our position goes out 30 times a second whatever the frame rate (it was every third frame)
  sendT -= dt; const sendNow = sendT <= 0; if (sendNow) sendT = Math.max(0, sendT + 1 / 30);
  if (sendNow && inMatch()) net.send('ps', encodeLocal(player, player.weaponIndex, { firing: player.firing, idle: input.idleSeconds > IDLE_FLAG }), true);
  if (shotQueue.length) net.broadcast('shots', { k: player.weapon.kind, e: shotQueue.splice(0) });
  if (net.isHost && inMatch() && remote.size > 0) game.clockStarted = true;
  const clockOn = inMatch() && !game.over && (net.isHost ? !!game.clockStarted : clockRunning);
  if (inMatch() && !game.over) { if (clockOn) matchLeft = Math.max(0, matchLeft - dt); if (net.isHost) { clockT -= dt; if (clockT <= 0) { clockT = 2; net.send('clock', { left: Math.round(matchLeft), on: clockOn }); } } hud.setTimer(clockOn ? mmss(matchLeft) : 'the clock starts when someone joins'); }
  if (net.isHost && clockOn) { game.matchT += dt; if (matchLeft <= 0) { const rows = sortedScores(); const w = rows.length ? { id: rows[0][0], name: rows[0][1].name } : { id: net.id, name: myName }; net.send('end', w); endMatch(w); } }
}
function leaveOnline(reason) {
  deathCam.stop(true);
  if (run.active && run.mode === 'ffa') finishRun('left');
  net.leave(); for (const id of [...remote.keys()]) removeRemote(id); lobby.players.clear(); scores.clear(); hud.setBoard(null);
  if (game.state !== 'start') { game.state = 'start'; game.mode = 'solo'; setArena(false); resetGame(); hud.setGameplayVisible(false); }
  game.menu = false; lobby.status = reason || ''; screen = 'online'; showStart();
}
async function createLobby(isPublic) {
  setStatus('Creating a lobby…');
  try { await net.host({ isPublic }); }
  catch (err) { setStatus(friendlyError(err)); unlockButtons(); return; }
  lobby.isPublic = isPublic; lobby.map = mapKey; lobby.players.clear(); lobby.players.set(net.id, { name: myName }); lobby.hostId = net.id; lobby.status = '';
  game.state = 'lobby'; screen = 'lobby'; showStart();
}
async function joinLobby(code) {
  setStatus('Connecting…');
  try { await net.join(code, { name: myName }); } catch (err) { setStatus(friendlyError(err)); unlockButtons(); return; }
  lobby.isPublic = net.isPublic; lobby.status = ''; game.state = 'lobby'; screen = 'lobby'; showStart();
}
async function quickPlay() {
  try { await net.quickJoin({ name: myName }, setStatus); lobby.isPublic = true; lobby.status = ''; game.state = 'lobby'; screen = 'lobby'; showStart(); return; }
  catch (err) { if (!/no open public/.test(String(err.message))) { setStatus(friendlyError(err)); unlockButtons(); return; } }
  setStatus('No open lobbies · opening a public one for you…');
  await createLobby(true);
}
function friendlyError(err) {
  const m = String(err && err.message || err || ''); const t = String(err && err.type || '');
  if (/network|server-error|socket-error|socket-closed/.test(t)) return 'Could not reach the matchmaking server · check your connection';
  if (!m || m === 'Error') return 'Something went wrong';
  if (/networking library/.test(m)) return 'Could not load the networking library · check your connection and reload';
  if (/timed out|signalling/.test(m)) return 'Could not reach the matchmaking server · check your connection';
  if (/no lobby with that code/.test(m)) return 'No lobby with that code · double-check it with your friend';
  if (/no answer/.test(m)) return 'Found the lobby but could not connect · one of you may be on a network that blocks direct connections';
  if (/full/.test(m)) return 'That lobby is full · try another code';
  if (/leave the lobby/.test(m)) return 'Leave your current lobby first';
  return m;
}
function setStatus(t) { lobby.status = t; const el = hud.el.panel.querySelector('#status'); if (el) el.textContent = t; }

// ---------------- screens ----------------
function wireName(box) {
  const nb = box.querySelector('#setName'); if (!nb) return;
  nb.addEventListener('input', (e) => { myName = guestName = e.target.value.trim().slice(0, 14) || myName; localStorage.setItem('doodle_name', myName); player.name = myName; net.hostName = myName; const av = box.querySelector('#olAvatar'); if (av) av.innerHTML = avatar(myName, 64); });
}
function checkpointHTML() {
  if (checkpoint < 5) return '';
  let h = '<div class="checkpoints"><span>Checkpoints</span>';
  for (let w = 5; w <= checkpoint; w += 5) h += `<button type="button" data-cp="${w}">Wave ${w}</button>`;
  return h + '</div>';
}
function wireCheckpoints(onGo) { const box = hud.el.panel.querySelector('.checkpoints'); if (!box) return; box.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button'); if (b) onGo(Number(b.dataset.cp)); }); }
const mapName = (k) => (LEVELS.find((m) => m.key === k) || LEVELS[0]).name;
function mapHTML(sel, canPick) { if (LEVELS.length < 2) return ''; return `<div class="mapsel" id="mapsel"><span>Map</span>${LEVELS.map((m) => `<button type="button" class="mapbtn${m.key === sel ? ' on' : ''}" data-map="${m.key}" ${canPick ? '' : 'disabled'}>${m.name}<i>${m.blurb}</i></button>`).join('')}</div>`; }
function wireMap(onPick) { const box = hud.el.panel.querySelector('#mapsel'); if (!box) return; box.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('.mapbtn'); if (b && !b.disabled) onPick(b.dataset.map); }); }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function acctChipHTML() {
  const st = account.state, lv = levelInfo(account.stats.xp).level;
  const who = st === 'signed' ? esc(account.name) : st === 'loading' ? 'Connecting…' : st === 'needsName' ? 'Pick a name' : st === 'offline' ? (account.name ? esc(account.name) + ' · offline' : 'Offline') : account.cloud ? 'Guest · sign in' : 'Guest';
  return `<span class="who">${who}</span><span class="lv">Lv ${lv}</span>`;
}
function playerCardHTML() {
  const S = account.stats, L = levelInfo(S.xp), st = account.state;
  const mb = Math.max(S['bestScore_' + mapKey] || 0, mapKey === 'district' ? best : 0);
  const name = (st === 'signed' || st === 'offline') && account.name ? account.name : account.cloud ? 'Guest' : 'You';
  const status = st === 'signed' ? `${icon('check')} signed in` : st === 'loading' ? 'connecting…' : st === 'needsName' ? `${icon('pen')} pick a name to finish signing up` : st === 'offline' ? 'offline · runs sync later' : account.cloud ? `${icon('door')} playing as a guest · click to sign in` : 'stats saved on this device';
  const recent = (S.ach || []).slice(-6).map((id) => ACH_BY_ID.get(id)).filter(Boolean);
  return `<div class="pcard" id="acctBtn" role="button" tabindex="0">
      <div class="pctop"><div class="pcav">${avatar(name, 84)}</div>
        <div class="pcinfo"><div class="pcname">${esc(name)} <span class="lv">Lv ${L.level}</span></div><div class="pcstatus">${status}</div>${xpBar(S.xp)}</div></div>
      <div class="pcstats"><div>${icon('star')}<b>${fmt(mb)}</b><span>best score</span></div><div>${icon('wave')}<b>${S.bestWave || 0}</b><span>best wave</span></div><div>${icon('skull')}<b>${fmt(S.kills)}</b><span>kills</span></div></div>
      <div class="pcrank" id="pcrank"></div>
      <div class="pcach">${recent.length ? recent.map((a) => `<span class="mini" title="${esc(a.name)}">${icon(a.icon)}</span>`).join('') + `<em>${(S.ach || []).length} badges</em>` : '<em>no badges yet · go earn some</em>'}</div>
    </div>`;
}
function mainHTML() {
  return `<div class="menu2" id="menu2">
    <div class="mleft">
      <div class="brand"><div class="logo">Doodle <span>District</span></div>${scribble(380)}<div class="tagline">a notebook survival shooter</div></div>
      <div class="bigbtns">
        <button type="button" class="big play" id="soloBtn">${icon('play')}<span>PLAY<i>solo · survive the waves</i></span></button>
        <button type="button" class="big onl" id="onlineBtn">${icon('users')}<span>PLAY ONLINE<i>free for all · up to 10 players</i></span></button>
      </div>
      <div class="tiles">
        <button type="button" id="lbBtn">${icon('trophy')}<span>Leaderboard</span></button>
        <button type="button" id="profBtn">${icon('medal')}<span>Profile</span></button>
        <button type="button" id="setBtn">${icon('gear')}<span>Settings</span></button>
        <button type="button" id="ctlBtn">${icon('pad')}<span>Controls</span></button>
      </div>
      ${mapHTML(mapKey, true)}${checkpointHTML()}
    </div>
    <div class="mright">
      ${playerCardHTML()}
      <div class="top5"><div class="t5h">${icon('crown')} Top 5 · ${esc(mapNameOf(mapKey))}</div><div id="top5"><div class="hint">${icon('pen', 'spin')} loading…</div></div><button type="button" class="link" id="lbBtn2">Full leaderboard →</button></div>
    </div>
  </div>
  <div class="mhint">press <b>${hud.key('confirm')}</b> to play · <b>M</b> toggles music</div>`;
}
let mainGen = 0;
// the top-5 preview and your rank on the menu card, filled in once the board answers
async function fillMainExtras() {
  const gen = ++mainGen; const live = () => mainGen === gen && screen === 'main' && game.state === 'start' && !meta.isOpen;
  let rows = null; const field = 'bestScore_' + mapKey;
  try {
    if (account.online && account.state !== 'offline') rows = (await account.top(field, 5)).map((r) => ({ name: r.name, v: r.value, xp: r.xp, me: r.uid === account.uid, sub: 'wave ' + r.wave }));
    else rows = account.localRuns(mapKey).slice(0, 5).map((r) => ({ name: 'Your run', v: r.s, local: true, sub: 'wave ' + r.w + ' · ' + new Date(r.d).toLocaleDateString() }));
  } catch (e) { rows = null; }
  if (!live()) return; const el = hud.el.panel.querySelector('#top5'); if (!el) return;
  el.innerHTML = rows === null ? '<div class="hint">The leaderboard is unavailable right now</div>' : rows.length
    ? rows.map((r, i) => `<div class="t5row${r.me ? ' me' : ''}${i === 0 ? ' first' : ''}"><span class="rk">${i === 0 ? icon('crown') : i + 1}</span>${r.local ? icon('pen', 'rowic') : avatar(r.name, 28)}<span class="nm">${esc(r.name)}<i>${esc(r.sub)}</i></span><b>${fmt(r.v)}</b></div>`).join('')
    : `<div class="hint">${account.online ? 'No scores yet · be the first' : 'Your best runs will show up here'}</div>`;
  const v = account.stats[field] || 0;
  if (account.signedIn && account.online && v > 0) {
    try { const [r, t] = await Promise.all([account.rankOf(field, v), account.total(field)]); const rk = live() && hud.el.panel.querySelector('#pcrank'); if (rk) rk.innerHTML = `${icon('trophy')} <b>#${fmt(r)}</b> of ${fmt(Math.max(t, r))} all-time · top ${Math.max(1, Math.ceil(r / Math.max(t, r) * 100))}%`; } catch (e) { /* offline */ }
  }
}
const MATCH_RULES = () => `<div class="olcard rules"><div class="olh">${icon('trophy')} How a match works</div><ul>
  <li>${icon('skull')}<span>first to <b>${FFA_TARGET}</b> kills wins</span></li><li>${icon('clock')}<span><b>${Math.round(FFA_TIME / 60)} minute</b> cap, starting once a second player is in</span></li>
  <li>${icon('heart')}<span>health comes back after a few seconds out of combat</span></li><li>${icon('shield')}<span>back in <b>${RESPAWN}s</b> with a spawn shield</span></li>
  <li>${icon('sword')}<span>a raised katana parries slashes and turns bullets</span></li><li>${icon('door')}<span>people can join a match in progress</span></li></ul></div>`;
function onlineHTML() {
  return `<div class="olwrap" id="online">
    <div class="mhead">${icon('users', 'hicon')}<div><h1>Play online</h1>${scribble(420)}<h2>free for all · first to ${FFA_TARGET} kills · up to 10 players</h2></div></div>
    <div class="olgrid">
      <div class="olcol">
        <div class="olcard you"><div class="olh">${icon('user')} Playing as</div>
          <div class="yrow"><span class="yav" id="olAvatar">${avatar(myName, 64)}</span>${account.signedIn ? `<div><b class="acctname">${esc(myName)}</b><span class="hint">your account name</span></div>` : `<div class="yname"><input type="text" class="namebox" id="setName" maxlength="14" value="${esc(myName)}" spellcheck="false"><span class="hint">${account.cloud ? 'sign in to keep one name everywhere' : 'type any name'}</span></div>`}</div></div>
        <button type="button" class="olbig" id="quickBtn">${icon('bolt')}<span>QUICK PLAY<i>joins the fullest open lobby, or opens one for you</i></span></button>
        <div class="olcard"><div class="olh">${icon('pen')} Start your own</div>
          <div class="vis"><label class="vopt"><input type="radio" name="vis" value="public" ${lobby.isPublic ? 'checked' : ''}><span>${icon('globe')}<b>Public</b><i>shows up in the list</i></span></label><label class="vopt"><input type="radio" name="vis" value="private" ${lobby.isPublic ? '' : 'checked'}><span>${icon('lock')}<b>Private</b><i>friends with the code</i></span></label></div>
          <button type="button" class="wide" id="createBtn">${icon('sparkle')} Create lobby</button></div>
        <div class="olcard"><div class="olh">${icon('door')} Join a friend</div>
          <div class="coderow"><input type="text" id="codeBox" class="codein" placeholder="CODE" maxlength="5" autocomplete="off" spellcheck="false"><button type="button" id="joinBtn">Join</button></div></div>
      </div>
      <div class="olcol">
        <div class="olcard list" id="lobbylist"><div class="olh">${icon('globe')} Open lobbies <button type="button" class="alt small" id="refreshBtn">${icon('ricochet')} Refresh</button></div><div class="rows" id="lobbyRows">${lobbyListHTML()}</div></div>
        ${MATCH_RULES()}
      </div>
    </div>
    <div class="status" id="status">${esc(lobby.status || '')}</div>
    ${lobby.rejoinCode ? `<div class="row"><button type="button" class="olbig small" id="rejoinBtn">${icon('ricochet')}<span>REJOIN ${esc(lobby.rejoinCode)}</span></button></div>` : ''}
    <div class="row foot"><button type="button" class="alt" id="backBtn">${icon('door')} Back</button></div>
  </div>`;
}
function lobbyHTML() {
  const rows = lobbyRows(); const host = net.isHost; const n = rows.length, max = net.maxPlayers;
  const code = String(net.isHost ? (net.aliasCode || net.code) : (lobby.shown || net.code) || '').replace(/-\d+$/, '');
  const seats = []; for (let i = 0; i < max; i++) { const p = rows[i];
    seats.push(p ? `<div class="seat${p.id === net.id ? ' me' : ''}">${avatar(p.name, 44)}<div><b>${esc(p.name)}</b><span>${p.id === lobby.hostId ? icon('crown') + ' host' : 'ready'}${p.id === net.id ? ' · you' : ''}</span></div></div>` : `<div class="seat open">${icon('user')}<span>open seat</span></div>`); }
  return `<div class="olwrap lobby2" id="online">
    <div class="mhead">${icon('users', 'hicon')}<div><h1>Lobby</h1>${scribble(360)}<h2>free for all · first to ${FFA_TARGET} kills · ${n}/${max} players</h2></div></div>
    <div class="olgrid">
      <div class="olcol">
        <div class="olcard codecard"><div class="olh">${icon(lobby.isPublic ? 'globe' : 'lock')} ${lobby.isPublic ? 'Public lobby' : 'Private lobby'}</div>
          <div class="bigcode" id="copyBtn" title="click to copy">${esc(code)}</div>
          <div class="hint">${lobby.isPublic ? 'anyone can find it in the list or with Quick Play' : 'friends type this code under Play online → Join a friend'} · click the code to copy it</div></div>
        <div class="olcard">${mapHTML(lobby.map || mapKey, host) || `<div class="olh">${icon('map')} Map</div><div class="hint">${esc(mapNameOf(lobby.map || mapKey))}</div>`}</div>
        ${MATCH_RULES()}
      </div>
      <div class="olcol">
        <div class="olcard seats"><div class="olh">${icon('users')} Players <small>${n} / ${max}</small></div><div class="seatgrid">${seats.join('')}</div></div>
        <button type="button" class="olbig" id="startBtn">${icon('play')}<span>START MATCH<i>${n < 2 ? 'start now · others can join while it runs' : n + ' players ready · anyone can start'}</i></span></button>
        <div class="status" id="status">${esc(lobby.status || '')}</div>
        <div class="row foot"><button type="button" class="alt" id="leaveBtn">${icon('door')} Leave lobby</button></div>
      </div>
    </div>
  </div>`;
}
let lobbyList = null, listBusy = false;
function lobbyListHTML() {
  if (listBusy) return `<div class="hint pad">${icon('pen', 'spin')} looking for lobbies…</div>`;
  if (!lobbyList) return '<div class="hint pad">Press Refresh to look for open lobbies</div>';
  if (!lobbyList.length) return `<div class="empty small">${icon('globe')}<b>No open lobbies right now</b><span>Quick Play opens one, and others can find you.</span></div>`;
  return lobbyList.map((l) => `<div class="lobbyrow2">${avatar(l.hostName || l.code, 42)}<div class="lr-main"><b>${esc(l.hostName || 'Someone')}'s lobby</b><span><i class="code small">${esc(l.code)}</i> ${l.inMatch ? icon('flame') + ' match on' : icon('clock') + ' waiting'}</span></div><div class="pips" title="${l.players} of ${l.max}">${Array.from({ length: l.max }, (_, i) => `<i class="${i < l.players ? 'on' : ''}"></i>`).join('')}<em>${l.players}/${l.max}</em></div>${l.full ? '<span class="full">full</span>' : `<button type="button" data-join="${esc(l.code)}">Join</button>`}</div>`).join('');
}
async function refreshLobbies() {
  if (listBusy || net.active) return; listBusy = true; const box = hud.el.panel.querySelector('#lobbyRows'); if (box) box.innerHTML = lobbyListHTML();
  let err = null; try { lobbyList = await net.listLobbies({ name: myName }); } catch (e) { lobbyList = []; err = e; }
  listBusy = false; const rows = hud.el.panel.querySelector('#lobbyRows'); if (rows) rows.innerHTML = err ? `<div class="hint">Lookup failed: ${esc(friendlyError(err))}</div>` : lobbyListHTML();
}
function wireOnline() {
  const box = hud.el.panel.querySelector('#online'); if (!box) return;
  box.addEventListener('click', (e) => e.stopPropagation()); box.addEventListener('keydown', (e) => e.stopPropagation());
  const q = (id) => box.querySelector('#' + id); wireName(box);
  if (q('quickBtn')) q('quickBtn').addEventListener('click', () => { lockButtons(box); quickPlay(); });
  if (q('createBtn')) q('createBtn').addEventListener('click', () => { lockButtons(box); createLobby(box.querySelector('input[name=vis]:checked').value === 'public'); });
  if (q('joinBtn')) { q('joinBtn').addEventListener('click', () => { const c = q('codeBox').value.trim().toUpperCase(); if (!c) { setStatus('Enter the code your friend gave you'); return; } lockButtons(box); joinLobby(c); }); q('codeBox').addEventListener('keydown', (e) => { if (e.key === 'Enter') q('joinBtn').click(); }); }
  if (q('rejoinBtn')) q('rejoinBtn').addEventListener('click', () => { const c = lobby.rejoinCode; lobby.rejoinCode = null; lockButtons(box); joinLobby(c); });
  if (q('backBtn')) q('backBtn').addEventListener('click', () => { lobby.status = ''; lobby.rejoinCode = null; screen = 'main'; showStart(); });
  if (q('refreshBtn')) { q('refreshBtn').addEventListener('click', () => refreshLobbies()); if (!lobbyList && !listBusy) refreshLobbies(); }
  if (q('lobbyRows')) q('lobbyRows').addEventListener('click', (e) => { const b = e.target.closest('button[data-join]'); if (b) { lockButtons(box); joinLobby(b.dataset.join); } });
  wireMap((k) => { if (net.isHost) { lobby.map = k; broadcastLobby(); } });
  if (q('startBtn')) q('startBtn').addEventListener('click', () => { if (net.isHost) hostStart(); else { net.send('startreq', {}); setStatus('Asking the host to start…'); } });
  if (q('leaveBtn')) q('leaveBtn').addEventListener('click', () => { lobby.rejoinCode = null; leaveOnline(''); });
  if (q('copyBtn')) q('copyBtn').addEventListener('click', () => { const c = q('copyBtn').textContent.trim(); const done = () => { setStatus('Code ' + c + ' copied'); q('copyBtn').classList.add('copied'); }; try { navigator.clipboard.writeText(c).then(done, () => setStatus('Code: ' + c)); } catch (e) { setStatus('Code: ' + c); } });
}
function lockButtons(box) { for (const b of box.querySelectorAll('button')) if (b.id !== 'backBtn') b.disabled = true; }
function unlockButtons() { const box = hud.el.panel.querySelector('#online'); if (box) for (const b of box.querySelectorAll('button')) b.disabled = false; }
function renderLobby() { if (game.state === 'lobby') showStart(); }
function showStart() {
  hud.setGameplayVisible(false);
  if (game.state === 'lobby') screen = 'lobby';
  if (screen === 'meta' && meta.isOpen) { meta._render(meta.view, meta.arg); return; }
  if (screen === 'meta') screen = 'main';
  if (meta.isOpen) meta.close();
  const html = screen === 'lobby' ? lobbyHTML() : screen === 'online' ? onlineHTML() : mainHTML();
  hud.showScreen(html);
  const p = hud.el.panel;
  if (screen === 'main') {
    wireCheckpoints((w) => beginAtWave(w)); wireMap((k) => { mapKey = k; localStorage.setItem('doodle_map', k); showStart(); });
    p.querySelector('#soloBtn').addEventListener('click', (e) => { e.stopPropagation(); begin(); });
    p.querySelector('#onlineBtn').addEventListener('click', (e) => { e.stopPropagation(); screen = 'online'; showStart(); });
    p.querySelector('#menu2').addEventListener('click', (e) => e.stopPropagation());
    wireMetaBtns(); fillMainExtras();
  } else wireOnline();
}
// ---------------- leaderboard, profile and account screens ----------------
const meta = new MetaUI({ hud, levels: LEVELS, onBack: metaBack, onAccountChange, settings: { page: () => settingsPage(), wire: (w) => wireSettingsPage(w), controls: () => controlsPage(), wireControls: (w) => wireControls(w) } });
function openMeta(view) { if (game.state === 'start') screen = 'meta'; meta.open(view); }
// pause menus send you to the same Settings and Controls notebooks
function pauseBtnsHTML() { return `<div class="row foot pbtns"><button type="button" id="setBtnP">${icon('gear')} Settings</button><button type="button" id="ctlBtnP">${icon('pad')} Controls</button></div>`; }
function wirePauseBtns() { const p = hud.el.panel; for (const [id, v] of [['setBtnP', 'settings'], ['ctlBtnP', 'controls']]) { const b = p.querySelector('#' + id); if (b) b.addEventListener('click', (e) => { e.stopPropagation(); openMeta(v); }); } }
function metaBack() {
  if (game.state === 'dead') { showDead(); return; }
  if (game.state === 'pause' || (online() && game.menu && (game.state === 'play' || game.state === 'dying'))) { showPause(); return; }
  screen = 'main'; showStart();
}
function wireMetaBtns() {
  const p = hud.el.panel; const on = (id, view) => { const b = p.querySelector('#' + id); if (b) b.addEventListener('click', (e) => { e.stopPropagation(); openMeta(view); }); };
  on('lbBtn', 'leaders'); on('lbBtn2', 'leaders'); on('profBtn', 'profile'); on('acctBtn', 'account'); on('setBtn', 'settings'); on('ctlBtn', 'controls');
}
function onAccountChange() {
  if (account.signedIn && account.name) myName = account.name; else myName = guestName;
  player.name = myName; net.hostName = myName;
  if (game.state === 'start' && screen === 'main' && !meta.isOpen && hud.el.panel.querySelector('#menu2')) showStart();
}

// ---------------- runs: stats, achievements, live rank ----------------
let lastResult = null, liveBoard = null, liveScore = -1, achT = 0;
const toasted = new Set();
function startRun(mode, map, wave = 1) {
  run.reset(mode, map, wave); toasted.clear(); lastResult = null; liveBoard = null; liveScore = -1; hud.setLiveRank('');
  if (mode === 'solo') account.liveBoard(map).then((b) => { if (run.active && run.map === map) { liveBoard = b; liveScore = -1; } }).catch(() => {});
}
// the run is over: fold it into lifetime stats, unlock what it earned, save (device or account)
function finishRun(kind) {
  if (!run.active) return null;
  run.active = false; run.ended = true;
  if (run.mode === 'solo') { run.score = game.score; run.wave = Math.max(run.wave, game.wave); }
  const before = account.stats, after = applyRun(before, run);
  const fresh = newAchievements(after, run); after.ach = [...after.ach, ...fresh];
  for (const id of fresh) if (!toasted.has(id)) { toasted.add(id); const a = ACH_BY_ID.get(id); if (kind !== 'dead') hud.toast('Achievement unlocked', esc(a.name), esc(a.desc), icon(a.icon)); }
  const prevBest = run.mode === 'solo' ? Math.max(before['bestScore_' + run.map] || 0, run.map === 'district' ? best : 0) : 0;
  const res = { kind, mode: run.mode, map: run.map, score: run.score, wave: run.wave, kills: run.kills, xp: run.xp(), levelBefore: levelInfo(before.xp).level, levelAfter: levelInfo(after.xp).level, newBest: run.mode === 'solo' && run.score > prevBest && run.score > 0, prevBest, ach: fresh, run, local: null, rankHTML: null };
  if (run.mode === 'solo' && run.score > 0) res.local = account.addLocalRun(run.map, run);
  if (run.mode === 'solo' && liveBoard && liveBoard.source === 'cloud') {
    const myBest = after['bestScore_' + run.map] || 0, v = liveBoard.values; let k = 0; while (k < v.length && v[k] > myBest) k++;
    if (k > 0) res.nextGoal = { gap: v[k - 1] - myBest + 1, name: liveBoard.names[k - 1], rank: k };
  }
  if (run.score > best) { best = run.score; localStorage.setItem('doodle_best', String(best)); }
  res.saving = account.commit(after); lastResult = res;
  return res;
}
function checkLiveAchievements() {
  if (!run.active || !run.dirty) return; run.dirty = false;
  const L = applyRun(account.stats, run);
  for (const id of newAchievements(L, run)) if (!toasted.has(id)) { toasted.add(id); const a = ACH_BY_ID.get(id); hud.toast('Achievement unlocked', esc(a.name), esc(a.desc), icon(a.icon)); audio.pickup(); }
}
// where this run's score would land on the all-time board for this map, while you play
function updateLiveRank() {
  if (!run.active || run.mode !== 'solo' || !liveBoard) return;
  const s = game.score; if (s === liveScore) return; liveScore = s;
  const v = liveBoard.values; let lo = 0, hi = v.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v[m] > s) lo = m + 1; else hi = m; }
  const above = lo, gap = above > 0 ? v[above - 1] - s + 1 : 0; let html = '';
  if (liveBoard.source === 'cloud') {
    if (!v.length) html = s > 0 ? '<b>#1</b> all-time · first on the board' : '';
    else if (above >= v.length && liveBoard.total > v.length) html = `top ${v.length} needs <b>${fmt(v[v.length - 1] - s + 1)}</b> more`;
    else if (s <= 0) html = `#1 all-time is ${fmt(v[0])}`;
    else html = `<b>#${above + 1}</b> all-time` + (above > 0 ? ` · ${fmt(gap)} to pass ${esc(liveBoard.names[above - 1])}` : ' · top of the board');
  } else if (s > 0) {
    html = !v.length ? 'first run on record' : above === 0 ? '<b>new personal best</b>' : `your <b>#${above + 1}</b> run · ${fmt(gap)} to your #${above}`;
  }
  hud.setLiveRank(html);
}
function rankLine(r) {
  // what the leaderboard says about a finished solo run, as a big rank number plus details
  const card = (big, title, lines) => `<div class="rkbig">${big}</div><div class="rktext"><b>${title}</b>${lines.map((l) => `<span>${l}</span>`).join('')}</div>`;
  return (async () => {
    const field = 'bestScore_' + r.map, mapName = esc(mapNameOf(r.map));
    if (account.online && account.state !== 'offline' && r.score > 0) {
      const myBest = account.stats[field] || 0; const mine = account.signedIn && myBest > r.score ? 1 : 0;
      const [above, total] = await Promise.all([account.rankOf(field, r.score), account.total(field)]); const runRank = Math.max(1, above - mine);
      if (account.signedIn) {
        const lines = [];
        if (mine) lines.push(`${icon('star')} your best is <b>#${fmt(await account.rankOf(field, myBest))}</b>`);
        lines.push(`${icon('users')} ${fmt(Math.max(total, runRank))} players on this board · top ${Math.max(1, Math.ceil(runRank / Math.max(total, runRank) * 100))}%`);
        if (account.stats.bestWave > 0) lines.push(`${icon('wave')} furthest wave <b>#${fmt(await account.rankOf('bestWave', account.stats.bestWave))}</b> · ${icon('skull')} kills <b>#${fmt(await account.rankOf('kills', account.stats.kills))}</b>`);
        if (r.nextGoal) lines.push(`${icon('target')} next: <b>${fmt(r.nextGoal.gap)}</b> more to pass ${esc(r.nextGoal.name)} (#${r.nextGoal.rank})`);
        return card('#' + fmt(runRank), `this run, all-time on ${mapName}`, lines);
      }
      return card('#' + fmt(runRank), `where this run would place on ${mapName}`, [`${icon('users')} ${fmt(total + 1)} players`, `<a class="signin" data-go="account">Sign in</a> to put it on the board`]);
    }
    if (r.local) {
      const lines = [r.local.of === 1 ? 'first run on record on this device' : `of ${r.local.of} runs on this device`];
      if (account.cloud && account.state === 'offline') lines.push('offline · it will sync later');
      return card('#' + r.local.place, r.local.place === 1 && r.local.of > 1 ? 'your best run yet' : 'your runs on ' + mapName, lines);
    }
    return '';
  })().catch((e) => { console.warn(e); return '<span class="hint">The leaderboard is unavailable right now</span>'; });
}
async function fillRanks(r) {
  const html = await rankLine(r); r.rankHTML = html || '&nbsp;';
  const el = hud.el.panel.querySelector('#ranks'); if (el && lastResult === r && game.state === 'dead' && !meta.isOpen) el.innerHTML = r.rankHTML;
}
async function fillMatchSummary(r) {
  const R = r.run; const achs = r.ach.map((id) => ACH_BY_ID.get(id)).filter(Boolean);
  let html = `<div class="sgrid run">${R.won ? statCard('trophy', '+1', 'win', 'win') : ''}${statCard('skull', R.kills, 'kills')}${statCard('heart', R.deaths, 'deaths')}${statCard('target', (R.kills / Math.max(1, R.deaths)).toFixed(2), 'K/D')}${statCard('flame', R.bestStreak, 'best streak')}${statCard('sparkle', '+' + fmt(r.xp), 'XP')}</div>`;
  if (r.levelAfter > r.levelBefore) html += `<div class="lvup">${icon('sparkle')} Level up! <b>${r.levelBefore} → ${r.levelAfter}</b></div>`;
  if (achs.length) html += `<div class="unlocked"><div class="achs">${achs.map((a) => achTile(a, account.stats, true)).join('')}</div></div>`;
  const put = () => { const el = hud.el.panel.querySelector('#matchsum'); if (el && game.state === 'over') el.innerHTML = html; };
  put();
  if (account.signedIn) {
    try { const S = account.stats; const w = S.ffaWins > 0 ? await account.rankOf('ffaWins', S.ffaWins) : null; if (w) { html += `<div class="hint">${icon('trophy')} ${S.ffaWins} online wins · <b>#${fmt(w)}</b> all-time</div>`; put(); } } catch (e) { /* offline */ }
  }
}
const mapNameOf = (k) => (LEVELS.find((m) => m.key === k) || { name: k }).name;
function showPause() {
  if (online()) {
    hud.showScreen(`<div class="endtop"><h1>Menu</h1>${scribble(300)}</div><h2>Free for all · lobby ${String(net.aliasCode || net.code || '').replace(/-\d+$/, '')}</h2><div class="scoreboard">${sortedScores().map(([id, s]) => `<div class="${id === net.id ? 'me' : ''}"><span>${esc(s.name)}</span><span>${s.kills} K · ${s.deaths} D</span></div>`).join('')}</div>${pauseBtnsHTML()}<div class="online" id="online"><div class="row"><button type="button" class="alt" id="leaveBtn">Leave match</button></div></div><div class="go">Click anywhere (or press ${hud.key('confirm')}) to keep playing</div>`);
    wirePauseBtns(); wireOnline(); return;
  }
  hud.showScreen(`<div class="endtop"><h1>Paused</h1>${scribble(320)}</div><div class="sgrid run three">${statCard('wave', game.wave, 'wave')}${statCard('star', fmt(game.score), 'score')}${statCard('skull', game.kills, 'kills')}</div>${run.active && liveBoard ? `<div class="hint">${hud.el.liverank.innerHTML}</div>` : ''}${pauseBtnsHTML()}${menuBtnHTML()}<div class="go">Click anywhere (or press ${hud.key('confirm')}) to resume</div>`);
  wirePauseBtns(); wireMenuBtn();
}
function showClickToPlay() { hud.showScreen(`<h1>Match on</h1><h2>Free for all · first to ${FFA_TARGET} kills</h2><div class="go">Click anywhere (or press ${hud.key('confirm')}) to fight</div>`); }
function showDead() {
  hud.setGameplayVisible(false); const r = lastResult || finishRun('dead') || { score: game.score, wave: game.wave, kills: game.kills, xp: 0, ach: [], levelBefore: 1, levelAfter: 1, run, prevBest: best, map: mapKey };
  const R = r.run, acc = R.shots ? Math.round((R.hits / R.shots) * 100) + '%' : '—', S = account.stats;
  const achs = r.ach.map((id) => ACH_BY_ID.get(id)).filter(Boolean);
  const near = !achs.length ? achievementsNear(S) : [];
  hud.showScreen(`<div class="endscr" id="endscr">
    <div class="endtop"><h1 class="erased">Erased</h1>${scribble(380)}<div class="endsub">${esc(mapNameOf(r.map || mapKey))} · reached wave <b>${r.wave}</b>${r.run && r.run.startWave > 1 ? ` · from checkpoint ${r.run.startWave}` : ''}</div></div>
    <div class="endgrid">
      <div class="bigscore${r.newBest ? ' best' : ''}"><span>score</span><b>${fmt(r.score)}</b>${r.newBest ? `<em>${icon('star')} new personal best</em>` : r.prevBest ? `<i>your best: ${fmt(r.prevBest)}</i>` : ''}</div>
      <div class="rankcard" id="ranks">${r.rankHTML || `<span class="hint">${icon('pen', 'spin')} checking the leaderboard…</span>`}</div>
    </div>
    <div class="sgrid run">${statCard('skull', r.kills, 'kills')}${statCard('target', acc, 'accuracy')}${statCard('head', R.headshots, 'headshots')}${statCard('bolt', R.bestCombo ? 'x' + R.bestCombo : '—', 'best combo')}${statCard('clock', mmss(R.t), 'time')}${statCard('sparkle', '+' + fmt(r.xp), 'XP')}</div>
    ${r.levelAfter > r.levelBefore ? `<div class="lvup">${icon('sparkle')} Level up! <b>${r.levelBefore} → ${r.levelAfter}</b>${xpBar(S.xp)}</div>` : ''}
    ${achs.length ? `<div class="unlocked"><h3>${icon('medal')} Unlocked this run</h3><div class="achs">${achs.map((a) => achTile(a, S, true)).join('')}</div></div>` : near.length ? `<div class="unlocked"><h3>${icon('sparkle')} So close</h3><div class="achs">${near.map((a) => achTile(a, S, false)).join('')}</div></div>` : ''}
    ${checkpointHTML()}
    <div class="row foot"><button type="button" class="primary" id="againBtn">${icon('play')} Play again</button><button type="button" id="lbBtn">${icon('trophy')} Leaderboard</button><button type="button" id="profBtn">${icon('medal')} Profile</button><button type="button" class="alt" id="menuBtn">${icon('door')} Main menu</button></div>
    <div class="mhint">or press <b>${hud.key('confirm')}</b> to draw again</div>
  </div>`);
  wireCheckpoints((w) => beginAtWave(w)); wireMenuBtn(); wireMetaBtns();
  const box = hud.el.panel.querySelector('#endscr'); box.addEventListener('click', (e) => e.stopPropagation());
  hud.el.panel.querySelector('#againBtn').addEventListener('click', (e) => { e.stopPropagation(); resume(); });
  const ranks = hud.el.panel.querySelector('#ranks'); ranks.addEventListener('click', (e) => { const a = e.target.closest('[data-go]'); if (a) { e.stopPropagation(); openMeta('account'); } });
  if (!r.rankHTML && r.mode === 'solo') fillRanks(r);
}
// two locked achievements you are closest to, for a run that unlocked nothing
function achievementsNear(S) {
  const have = new Set(S.ach || []);
  return [...ACH_BY_ID.values()].filter((a) => !have.has(a.id) && a.prog && (!a.req || LEVELS.some((l) => l.key === a.req))).map((a) => { const [c, g] = achProgress(a, S); return { a, f: c / g }; }).filter((x) => x.f < 1).sort((x, y) => y.f - x.f).slice(0, 2).map((x) => x.a);
}
function menuBtnHTML() { return '<div class="online menubtn"><div class="row"><button type="button" class="alt" id="menuBtn">Main menu</button></div></div>'; }
function wireMenuBtn() { const b = hud.el.panel.querySelector('#menuBtn'); if (b) b.addEventListener('click', (e) => { e.stopPropagation(); toMainMenu(); }); }
function toMainMenu() { if (run.active && game.mode === 'solo' && game.score > 0) finishRun('quit'); else run.active = false; game.state = 'start'; game.mode = 'solo'; game.menu = false; setArena(false); resetGame(); audio.reelLoop(false); input.exitLock(); hud.setGameplayVisible(false); screen = 'main'; showStart(); }
function toLobbyScreen() { net.inMatch = false; for (const r of remote.values()) r.lastSeen = performance.now(); setArena(true); resetGame(); game.state = 'lobby'; game.over = null; game.menu = false; hud.setGameplayVisible(false); hud.setBoard(null); screen = 'lobby'; showStart(); }

// ---------------- run control ----------------
function resetGame() {
  if (level.breakables.some((b) => !b.alive)) setLevel(loadedKey, arenaLoaded, true);
  enemies.clear(); effects.clear(); for (const p of pickups) R.scene.remove(p.mesh); pickups.length = 0; pickupClock = 0;
  player.maxHp = online() ? 110 : 120; player.regenDelay = online() ? 4 : 4.5; player.regenRate = online() ? 14 : 11;
  player.reset(level.playerStart); player.name = myName; player.lastHitBy = null; player.lastHit = null; enemies.mods.speed = 1; enemies.mods.damage = 1; hud.setModifier(''); hud.setBoss(null, null); game.boss = null; endFocus(); game.katanaStreak = 0;
  game.parrySlow = 0; postFx.impact = 0; postFx.burst = 0;
  game.score = 0; game.kills = 0; game.combo = 0; game.wave = 0; game.intermission = 0; game.queue = []; game.time = 0; game.over = null; game.matchT = 0; hud.setScore(0, 0); hud.setTimer(''); hud.setPvpScore(null); hud.setWave(1, 0); hud.setBoard(null);
}
function beginCommon() { deathCam.stop(true); audio.init(); audio.resume(); if (!input.usingGamepad) input.requestLock(); if (musicWanted && !audio.musicPlaying) audio.musicOn(true); hud.hideScreen(); hud.setGameplayVisible(true); game.menu = false; }
function begin() { game.mode = 'solo'; setArena(false); beginCommon(); if (game.state === 'start' || game.state === 'dead') { resetGame(); startRun('solo', mapKey, 1); startWave(1); } game.state = 'play'; }
function beginAtWave(n) { game.mode = 'solo'; setArena(false); beginCommon(); resetGame(); startRun('solo', mapKey, n); startWave(n); game.state = 'play'; }
function jumpToWave(n) { enemies.clear(); effects.clear(); enemies.mods.speed = 1; enemies.mods.damage = 1; endFocus(); game.intermission = 0; game.queue = []; startWave(n); hud.hideScreen(); hud.setGameplayVisible(true); game.state = 'play'; game.menu = false; audio.reelLoop(false); }
function hostStart() {
  scores.clear(); for (const [id, p] of lobby.players) scores.set(id, { name: p.name, kills: 0, deaths: 0 });
  // deal everyone a different spot, shuffled so the same people do not always start together
  setArena(true); const order = spawnSpots().map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const spawns = {}; [...lobby.players.keys()].forEach((id, i) => { spawns[id] = order[i % order.length]; });
  net.send('start', { spawns, map: lobby.map || mapKey }); startMatch(false, spawns[net.id]); sendScores();
}
function startMatch(late, spawnIdx) {
  net.inMatch = true; game.mode = 'ffa'; setArena(true); resetGame(); matchLeft = FFA_TIME; clockT = 0; game.clockStarted = false;
  startRun('ffa', knownMap(lobby.map || mapKey));
  // nobody sends snapshots in the lobby, so the silence clock restarts here or the sweep would drop everyone
  for (const r of remote.values()) r.lastSeen = performance.now();
  if (!scores.size) for (const [id, p] of lobby.players) scores.set(id, { name: p.name, kills: 0, deaths: 0 });
  const spots = spawnSpots(); player.reset(spawnIdx != null && spots[spawnIdx] ? spots[spawnIdx].clone() : arenaSpawn()); beginCommon(); game.state = 'play'; screen = 'lobby'; player.shieldT = 2;
  refreshScoreHud(); hud.message('Free for all', late ? 'You joined a match in progress' : 'First to ' + FFA_TARGET + ' kills · ' + Math.round(FFA_TIME / 60) + ' minutes · everyone is a target', 3);
  hud.tip(`Hold <b>${hud.key('score')}</b> for the scoreboard`, 5);
  // a match started by someone else's click cannot grab the mouse: ask for a click
  setTimeout(() => { if (game.state === 'play' && !input.pointerLocked && !input.usingGamepad) { game.menu = true; showClickToPlay(); } }, 250);
}
function pause() { if ((game.state !== 'play' && !(game.state === 'dying' && online())) || game.menu) return; if (!online()) game.state = 'pause'; game.menu = true; showPause(); audio.reelLoop(false); }
function resume() { if (online()) { game.menu = false; if (game.state === 'dying' && game.respawnT <= 0) game.respawnArm = input.lastActive; hud.hideScreen(); hud.setGameplayVisible(true); if (!input.usingGamepad) input.requestLock(); return; } begin(); }
Object.assign(window.__game, { startWave, updateWaves, begin, beginAtWave, jumpToWave, resetGame, spawnPickup, focusCandidate, enterFocus, pickSpawn, startMatch, createLobby, joinLobby, quickPlay, leaveOnline, hostStart });
hud.onScreenClick = () => {
  if (meta.isOpen) return;
  const st = game.state;
  if (st === 'over') { if (net.isHost) { net.send('backtolobby', {}); toLobbyScreen(); } return; }
  if (st === 'lobby') return;
  if (st === 'start') { if (screen === 'main') begin(); return; }
  if ((st === 'play' || st === 'dying') && game.menu) { resume(); return; }
  if (st === 'pause' || st === 'dead') resume();
};
canvas.addEventListener('click', () => { if (game.state === 'play' && !game.menu && !input.pointerLocked && !input.usingGamepad) input.requestLock(); });
input.onLockChange = (locked) => { if (!locked && (game.state === 'play' || (game.state === 'dying' && online())) && !game.menu && !input.usingGamepad) pause(); };
input.onDeviceChange = (pad) => { hud.setDevice(pad); hud.setWeapon(player.weapon.name, player.weapon.hint); };
window.addEventListener('pagehide', () => { if (run.active && (game.mode !== 'solo' || game.score > 0)) finishRun('closed'); if (net.active) net.leave(); });
// browsers only let audio start on a gesture; any press wakes the context if it went to sleep
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { audio.init(); audio.resume(); }, { passive: true });
hud.keyLabel = (a) => prefs.label(a); applyPref('all');
hud.setDevice(input.usingGamepad); hud.setWeapon(player.weapon.name, player.weapon.hint); showStart();

// ---------------- loop ----------------
let last = performance.now(), boardToggle = false, lockTipT = 0.5, musicHealT = 2, fpsT = 0;
// V-Sync on: one step per display refresh (requestAnimationFrame), optionally capped.
// V-Sync off: the loop runs uncapped on a message channel, so input is read and a frame is drawn
// as often as the machine can; the browser shows the newest one at each refresh.
let lastStep = 0, dispLast = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (dispLast) perf.display(now - dispLast); dispLast = now;
  if (!loopMode.vsync) return;
  if (loopMode.cap && now - lastStep < 1000 / loopMode.cap - 1.2) return;
  lastStep = now; step(now);
}
const mc = new MessageChannel();
mc.port1.onmessage = () => {
  if (loopMode.vsync) return;
  if (document.hidden) { setTimeout(() => mc.port2.postMessage(0), 250); return; }
  const now = performance.now();
  if (loopMode.cap && now - lastStep < 1000 / loopMode.cap - 0.3) { setTimeout(() => mc.port2.postMessage(0), Math.max(0, 1000 / loopMode.cap - (now - lastStep) - 1)); return; }
  lastStep = now; step(now); mc.port2.postMessage(0);
};
prefs.onChange((k) => { if ((k === 'vsync' || k === 'all') && prefs.values.vsync === 'off') mc.port2.postMessage(0); });
// browsers starve animation frames in hidden tabs; a host that alt-tabs would freeze everyone's
// match, so a coarse timer runs extra steps (never extra frame chains) while that happens
setInterval(() => { if (net.active && performance.now() - last > 300) step(performance.now()); }, 250);
function step(now) {
  const t0 = performance.now(), rawDt = (now - last) / 1000;
  // never more than 50 ms a step: a bigger jump (a tab coming back) makes the springs in the view model fly apart
  const dt = Math.min(0.05, rawDt); last = now;
  input.update(dt);
  const st = game.state; const playing = st === 'play' || st === 'dying';
  if (meta.isOpen && !playing) { if (input.pressed('pause')) meta.back(); }
  else if (st === 'start' || st === 'pause' || st === 'dead' || st === 'over') { if (input.pressed('jump') || input.pressed('confirm') || (st === 'pause' && input.pressed('pause'))) hud.onScreenClick(); }
  else if ((st === 'play' || (st === 'dying' && online())) && input.pressed('pause')) { if (game.menu) resume(); else { pause(); input.exitLock(); } }
  else if ((st === 'play' || st === 'dying') && game.menu && (input.pressed('jump') || input.pressed('confirm'))) resume();
  if (input.pressed('music')) { prefs.set('music', !musicWanted); hud.tip(musicWanted ? 'Music on' : 'Music off', 1.5); }
  if (online() && playing) {
    if (input.usingGamepad && input.pressed('score')) boardToggle = !boardToggle;
    const want = ((input.down('score') && !input.usingGamepad) || boardToggle) && !game.menu; if (want !== !hud.el.board.hidden) hud.setBoard(want ? boardHTML() : null);
  } else boardToggle = false;
  if (st === 'play' && !game.menu && !input.pointerLocked && !input.usingGamepad) { lockTipT -= dt; if (lockTipT <= 0) { lockTipT = 2.5; hud.tip('Click the screen to lock the mouse', 2); } }
  let scale = 1;
  if (game.hitstopT > 0) { game.hitstopT -= dt; scale = game.hitstopScale; }
  else if (game.focus.active) scale = FOCUS_SCALE;
  else if (game.parrySlow > 0) { game.parrySlow = Math.max(0, game.parrySlow - dt); const k = game.parrySlow / PARRY_SLOW; scale = 1 - 0.55 * k * k; }
  if (deathCam.active && st === 'dying') scale = Math.min(scale, deathCam.timeScale);
  const sdt = dt * scale;
  if (st === 'play' && !online()) updateFocus(dt); else endFocus();
  if (playing) {
    game.time += sdt; if (player.shieldT > 0) player.shieldT -= dt;
    run.tick(dt); if (game.mode === 'solo') updateLiveRank();
    achT -= dt; if (achT <= 0) { achT = 0.5; checkLiveAchievements(); }
    musicHealT -= dt; if (musicHealT <= 0) { musicHealT = 2; if (musicWanted && st === 'play' && !audio.musicPlaying && audio.ctx) audio.musicOn(true); if (input.anyInput) audio.resume(); }
    { const B = level.bounds, bp = player.body.pos; if (bp.x < B.minX - 8 || bp.x > B.maxX + 8 || bp.z < B.minZ - 8 || bp.z > B.maxZ + 8 || bp.y > 150) bp.y = -100; }
    player.update(sdt); enemies.update(sdt); effects.update(sdt); updatePickups(sdt); netUpdate(dt);
    if (st === 'play' && !online()) updateWaves(sdt);
    if (online()) updateArenaPickups(dt);
    if (game.comboT > 0) { game.comboT -= sdt; if (game.comboT <= 0) { game.combo = 0; hud.setScore(game.score, 0); } }
    if (st === 'dying') {
      game.deathT += dt;
      if (online()) {
        const before = Math.ceil(game.respawnT); game.respawnT -= dt; const left = Math.ceil(game.respawnT);
        if (left > 0) { if (left !== before || game.deathT <= dt) hud.message(String(left), 'Back in a moment', 1.1); }
        else if (before > 0) { game.respawnArm = input.lastActive; game.promptT = 0; }
        else if (!game.menu) {
          // waiting on a press: any key, button or click brings you back; pause opens the menu instead
          game.promptT -= dt; if (game.promptT <= 0) { game.promptT = 1.4; hud.message('Ready', `Press ${hud.key('confirm')} · any key or click brings you back`, 1.5); }
          if (input.lastActive !== game.respawnArm && !input.pressed('pause') && !input.down('pause')) respawnLocal();
        }
      }
      else if (deathCam.active ? deathCam.done : game.deathT > 0.95) { game.state = 'dead'; finishRun('dead'); showDead(); input.exitLock(); deathCam.reveal(); }
    }
  } else {
    game.time += dt; if (st === 'start' || st === 'dead' || st === 'lobby' || st === 'over') player.idleCam(game.time); effects.update(dt); if (net.active) netUpdate(dt);
    if (st === 'over') { game.overT += dt; if (net.isHost && game.overT > 8) { net.send('backtolobby', {}); toLobbyScreen(); } else if (!net.isHost && game.overT > 15) { toLobbyScreen(); } }
  }
  for (const a of level.animated) a.update(game.time);
  audio.setListener(player.eye, player.right);
  const w = player.weapon; if (w.isGun) hud.setAmmo(w.mag, w.reserve, w.magSize, w.reloading); else hud.setKatana();
  hud.setSlotsFrom(player.weapons, player.weaponIndex);
  hud.updateDamageNumbers(dt, projectNum); hud.setComboTimer(game.combo > 1 ? game.comboT / 3.5 : 0);
  hud.setGrenades(player.grenades); hud.setGrappleStamina(player.grapStam); hud.setHealth(player.hp, player.maxHp); hud.setSpread(w.spreadPx); hud.update(dt);
  if (online()) hud.setFocusMeter(playing, player.grapStam, false, 'GRAPPLE');
  else hud.setFocusMeter(playing && (w.kind === 'katana' || game.katanaStreak > 0 || game.focus.active), game.focus.active ? 1 : clamp(game.katanaStreak / KATANA_CHARGE_KILLS, 0, 1), game.focus.active, 'KATANA');
  if (game.boss) { if (game.boss.alive) hud.setBoss(game.boss.T.name, game.boss.hp / game.boss.maxHp); else { hud.setBoss(null, null); game.boss = null; } }
  audio.setIntensity(clamp((enemies.alive + game.queue.length + remote.size * 2) / 12, 0, 1) * (game.intermission > 0 ? 0.25 : 1));
  if (!postFx.hold) { postFx.impact = Math.max(0, postFx.impact - dt * 11); postFx.burst = Math.max(0, postFx.burst - dt * 2.4); } fx.impact = postFx.impact; fx.burst = postFx.burst;
  fx.hurt = player.hurtFx * prefs.values.hurtFx / 100; fx.flash = player.flashFx; fx.slow = scale < 1 && !game.parrySlow ? 1 : 0; fx.lowHp = (player.alive && player.hp < 30 ? 1 - player.hp / 30 : 0) * prefs.values.hurtFx / 100;
  if (deathCam.active) deathCam.update(dt);
  R.render(game.time, fx);
  if (!document.hidden) perf.frame(rawDt, performance.now() - t0);
  fpsT -= dt; if (fpsT <= 0) { fpsT = 0.5; hud.setFps(prefs.values.showFps ? perf.label : ''); }
}
const fx = { hurt: 0, flash: 0, slow: 0, lowHp: 0, impact: 0, burst: 0 };
requestAnimationFrame(tick); if (!loopMode.vsync) mc.port2.postMessage(0);
// accounts load after the game is already drawing, so the SDK never holds up the first frame
setTimeout(() => { account.init().then(() => onAccountChange()); }, 200);
