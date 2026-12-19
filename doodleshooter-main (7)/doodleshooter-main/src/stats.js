// Run tracking, lifetime totals, levels and achievements. Pure data: nothing in here touches the
// DOM or the network, so the same code runs for guests (saved on this device) and for accounts
// (saved in Firestore). The SCHEMA below is also what tools/gen-rules.mjs turns into the
// Firestore security rules, so the client and the server can never disagree about a field.

// kind: counter (only goes up, by at most `step` per save), best (only goes up, never above `max`),
// mask (bits only get added), number (free, bounded), list (achievement ids)
export const SCHEMA = {
  xp: { kind: 'counter', step: 6000000, max: 2e9 },
  runs: { kind: 'counter', step: 50, max: 1e7 },
  playtime: { kind: 'counter', step: 86400, max: 1e9 },
  bestScore: { kind: 'best', max: 50000000 },
  bestScore_district: { kind: 'best', max: 50000000 },
  bestScore_mexico: { kind: 'best', max: 50000000 },
  bestWave: { kind: 'best', max: 1000 },
  bestKillsRun: { kind: 'best', max: 100000 },
  bestCombo: { kind: 'best', max: 100000 },
  bestStreak: { kind: 'best', max: 10000 },
  longestShot: { kind: 'best', max: 2000, float: true },
  kills: { kind: 'counter', step: 20000, max: 1e9 },
  headshots: { kind: 'counter', step: 20000, max: 1e9 },
  airKills: { kind: 'counter', step: 20000, max: 1e9 },
  deflectKills: { kind: 'counter', step: 20000, max: 1e9 },
  executions: { kind: 'counter', step: 20000, max: 1e9 },
  grenadeKills: { kind: 'counter', step: 20000, max: 1e9 },
  katanaKills: { kind: 'counter', step: 20000, max: 1e9 },
  rifleKills: { kind: 'counter', step: 20000, max: 1e9 },
  shotgunKills: { kind: 'counter', step: 20000, max: 1e9 },
  sniperKills: { kind: 'counter', step: 20000, max: 1e9 },
  bossKills: { kind: 'counter', step: 2000, max: 1e8 },
  perfectParries: { kind: 'counter', step: 20000, max: 1e9 },
  pinatas: { kind: 'counter', step: 5000, max: 1e8 },
  shots: { kind: 'counter', step: 200000, max: 2e9 },
  hits: { kind: 'counter', step: 200000, max: 2e9 },
  ffaMatches: { kind: 'counter', step: 5, max: 1e7 },
  ffaWins: { kind: 'counter', step: 5, max: 1e7 },
  ffaKills: { kind: 'counter', step: 2000, max: 1e8 },
  ffaDeaths: { kind: 'counter', step: 2000, max: 1e8 },
  bossMask: { kind: 'mask', max: 7 },
  maps: { kind: 'mask', max: 3 },
  kdRank: { kind: 'number', max: 1e8 },
  ach: { kind: 'list', max: 64 },
};
export const STAT_FIELDS = Object.keys(SCHEMA);
export const MAP_BITS = { district: 1, mexico: 2 };
export const BOSS_BITS = { boss: 1, eraser: 2, inkblot: 4 };

export function emptyLifetime() {
  const L = {}; for (const k of STAT_FIELDS) L[k] = SCHEMA[k].kind === 'list' ? [] : 0; return L;
}
// fill in anything missing (older saves, a doc written before a field existed) and drop junk
export function normalizeLifetime(src) {
  const L = emptyLifetime(); if (!src || typeof src !== 'object') return L;
  for (const k of STAT_FIELDS) {
    const v = src[k];
    if (SCHEMA[k].kind === 'list') L[k] = Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, SCHEMA[k].max) : [];
    else if (typeof v === 'number' && isFinite(v) && v >= 0) L[k] = SCHEMA[k].float || SCHEMA[k].kind === 'number' ? Math.min(v, SCHEMA[k].max) : Math.min(Math.floor(v), SCHEMA[k].max);
  }
  return L;
}
export function mergeLifetimes(a, b) {
  const L = emptyLifetime();
  for (const k of STAT_FIELDS) {
    const s = SCHEMA[k];
    if (s.kind === 'list') L[k] = [...new Set([...(a[k] || []), ...(b[k] || [])])].slice(0, s.max);
    else if (s.kind === 'counter') L[k] = Math.min(s.max, (a[k] || 0) + (b[k] || 0));
    else if (s.kind === 'mask') L[k] = (a[k] || 0) | (b[k] || 0);
    else L[k] = Math.max(a[k] || 0, b[k] || 0);
  }
  L.kdRank = kdRank(L); return L;
}
export const kd = (L) => L.ffaKills / Math.max(1, L.ffaDeaths);
// K/D only ranks once you have a few finished matches behind you
export const kdRank = (L) => (L.ffaMatches >= 3 ? Math.min(Math.round(kd(L) * 100) / 100, L.ffaKills) : 0);

// ---------------- levels ----------------
export const xpFor = (level) => Math.round(2500 * Math.pow(Math.max(0, level - 1), 1.8));
export function levelInfo(xp) {
  let lv = 1; while (xpFor(lv + 1) <= xp && lv < 999) lv++;
  const a = xpFor(lv), b = xpFor(lv + 1);
  return { level: lv, into: xp - a, need: b - a, frac: Math.max(0, Math.min(1, (xp - a) / Math.max(1, b - a))) };
}

// ---------------- achievements ----------------
// test(L, R): L is lifetime totals including the run in progress, R is the run itself (or null)
export const ACHIEVEMENTS = [
  { id: 'first_blood', icon: 'skull', prog: (L) => [L.kills, 1], name: 'First Blood', desc: 'Erase your first doodle', test: (L) => L.kills >= 1 },
  { id: 'wave5', icon: 'wave', prog: (L) => [L.bestWave, 5], name: 'Warmed Up', desc: 'Reach wave 5', test: (L) => L.bestWave >= 5 },
  { id: 'wave10', icon: 'wave', prog: (L) => [L.bestWave, 10], name: 'Inked In', desc: 'Reach wave 10', test: (L) => L.bestWave >= 10 },
  { id: 'wave20', icon: 'wave', prog: (L) => [L.bestWave, 20], name: 'Margin Dweller', desc: 'Reach wave 20', test: (L) => L.bestWave >= 20 },
  { id: 'wave30', icon: 'wave', prog: (L) => [L.bestWave, 30], name: 'Off the Page', desc: 'Reach wave 30', test: (L) => L.bestWave >= 30 },
  { id: 'boss', icon: 'boss', prog: (L) => [L.bossKills, 1], name: 'Boss Eraser', desc: 'Defeat a boss', test: (L) => L.bossKills >= 1 },
  { id: 'allbosses', icon: 'crown', prog: (L) => [(L.bossMask & 1) + ((L.bossMask >> 1) & 1) + ((L.bossMask >> 2) & 1), 3], name: 'Full Sketchbook', desc: 'Defeat the Doodler, the Eraser and the Inkblot', test: (L) => (L.bossMask & 7) === 7 },
  { id: 'score10k', icon: 'star', prog: (L) => [L.bestScore, 10000], name: 'Five Figures', desc: 'Score 10,000 in one run', test: (L) => L.bestScore >= 10000 },
  { id: 'score50k', icon: 'star', prog: (L) => [L.bestScore, 50000], name: 'Ballpoint Legend', desc: 'Score 50,000 in one run', test: (L) => L.bestScore >= 50000 },
  { id: 'score150k', icon: 'trophy', prog: (L) => [L.bestScore, 150000], name: 'Fountain Pen', desc: 'Score 150,000 in one run', test: (L) => L.bestScore >= 150000 },
  { id: 'centurion', icon: 'medal', prog: (L) => [L.bestKillsRun, 100], name: 'Centurion', desc: '100 kills in a single run', test: (L) => L.bestKillsRun >= 100 },
  { id: 'k1000', icon: 'skull', prog: (L) => [L.kills, 1000], name: 'Thousand Strokes', desc: '1,000 lifetime kills', test: (L) => L.kills >= 1000 },
  { id: 'headhunter', icon: 'head', prog: (L) => [L.headshots, 100], name: 'Headhunter', desc: '100 headshot kills', test: (L) => L.headshots >= 100 },
  { id: 'sender', icon: 'ricochet', prog: (L) => [L.deflectKills, 25], name: 'Return to Sender', desc: '25 kills with bullets you sent back', test: (L) => L.deflectKills >= 25 },
  { id: 'parry10', icon: 'shield', prog: null, name: 'Perfect Form', desc: '10 perfect parries in one run', test: (L, R) => !!R && R.perfectParries >= 10 },
  { id: 'combo10', icon: 'bolt', prog: (L) => [L.bestCombo, 10], name: 'Combo King', desc: 'Reach a x10 combo', test: (L) => L.bestCombo >= 10 },
  { id: 'air50', icon: 'wing', prog: (L) => [L.airKills, 50], name: 'Air Superiority', desc: '50 kills while airborne', test: (L) => L.airKills >= 50 },
  { id: 'exec25', icon: 'sword', prog: (L) => [L.executions, 25], name: 'Executioner', desc: '25 focus-slash executions', test: (L) => L.executions >= 25 },
  { id: 'longshot', icon: 'scope', prog: (L) => [Math.floor(L.longestShot), 80], name: 'Long Shot', desc: 'A sniper kill from 80 m or more', test: (L) => L.longestShot >= 80 },
  { id: 'grenade3', icon: 'bomb', prog: null, name: 'Three in One', desc: 'Erase 3 doodles with one blast', test: (L, R) => !!R && R.flags.has('grenade3') },
  { id: 'steady', icon: 'target', prog: null, name: 'Steady Hand', desc: 'End a run of 40+ shots with 60% accuracy', test: (L, R) => !!R && R.ended && R.shots >= 40 && R.hits / R.shots >= 0.6 },
  { id: 'pinata25', icon: 'candy', prog: (L) => [L.pinatas, 25], name: 'Piñata Party', desc: 'Break 25 piñatas', req: 'mexico', test: (L) => L.pinatas >= 25 },
  { id: 'globetrotter', icon: 'globe', prog: (L) => [(L.maps & 1) + ((L.maps >> 1) & 1), 2], name: 'Globetrotter', desc: 'Play on both maps', req: 'mexico', test: (L) => (L.maps & 3) === 3 },
  { id: 'hour', icon: 'clock', prog: (L) => [Math.floor(L.playtime / 60), 60], name: 'Ink Stained', desc: 'Play for an hour in total', test: (L) => L.playtime >= 3600 },
  { id: 'ffa_win', icon: 'trophy', prog: (L) => [L.ffaWins, 1], name: 'Last Doodle Standing', desc: 'Win an online match', test: (L) => L.ffaWins >= 1 },
  { id: 'ffa_win10', icon: 'crown', prog: (L) => [L.ffaWins, 10], name: 'Undisputed', desc: 'Win 10 online matches', test: (L) => L.ffaWins >= 10 },
  { id: 'streak5', icon: 'flame', prog: (L) => [L.bestStreak, 5], name: 'Rampage', desc: '5 online kills without dying', test: (L) => L.bestStreak >= 5 },
  { id: 'level10', icon: 'sparkle', prog: (L) => [levelInfo(L.xp).level, 10], name: 'Regular', desc: 'Reach level 10', test: (L) => levelInfo(L.xp).level >= 10 },
];
export const ACH_BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
// how far along a locked achievement is: [current, goal] or null for ones earned in a single moment
export function achProgress(a, L) { if (!a.prog) return null; const [c, g] = a.prog(L); return [Math.min(c, g), g]; }

// ---------------- one run (solo) or one match (online) ----------------
const WEAPON_FIELD = { rifle: 'rifleKills', shotgun: 'shotgunKills', sniper: 'sniperKills', katana: 'katanaKills', focus: 'katanaKills', blast: 'grenadeKills', grenade: 'grenadeKills' };

export class RunStats {
  constructor() { this.reset('solo', 'district', 1); this.active = false; }
  reset(mode, map, startWave = 1) {
    this.mode = mode; this.map = map; this.active = true; this.ended = false; this.t = 0; this.startWave = startWave; this.wave = 0; this.score = 0;
    this.kills = 0; this.headshots = 0; this.airKills = 0; this.deflectKills = 0; this.executions = 0; this.bossKills = 0; this.bossMask = 0;
    this.byWeapon = { rifleKills: 0, shotgunKills: 0, sniperKills: 0, katanaKills: 0, grenadeKills: 0 };
    this.shots = 0; this.hits = 0; this.perfectParries = 0; this.parries = 0; this.pinatas = 0; this.grenades = 0; this.grapples = 0; this.damageTaken = 0;
    this.bestCombo = 0; this.longestShot = 0; this.deaths = 0; this.streak = 0; this.bestStreak = 0; this.won = false; this.finished = false;
    this.flags = new Set(); this._blastT = -9; this._blastN = 0; this.dirty = true;
  }
  tick(dt) { if (this.active && !this.ended) this.t += dt; }
  shot(hit) { this.shots++; if (hit) this.hits++; }
  // solo kills report how they happened; online kills are just counted
  kill(info = {}) {
    this.kills++; this.streak++; if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    if (info.crit) this.headshots++;
    if (info.air) this.airKills++;
    const src = info.source;
    if (src === 'deflect') this.deflectKills++;
    if (src === 'focus') this.executions++;
    const f = WEAPON_FIELD[src]; if (f) this.byWeapon[f]++;
    if (info.boss) { this.bossKills++; this.bossMask |= BOSS_BITS[info.boss] || 0; }
    if (src === 'sniper' && info.dist) this.longestShot = Math.max(this.longestShot, info.dist);
    if (src === 'blast') {
      // kills from one grenade all land within a few frames of each other
      if (this.t - this._blastT < 0.25) this._blastN++; else this._blastN = 1;
      this._blastT = this.t; if (this._blastN >= 3) this.flags.add('grenade3');
    }
    this.dirty = true;
  }
  death() { this.deaths++; this.streak = 0; this.dirty = true; }
  combo(n) { if (n > this.bestCombo) { this.bestCombo = n; this.dirty = true; } }
  parry(perfect) { this.parries++; if (perfect) { this.perfectParries++; this.dirty = true; } }
  // what this run adds to lifetime totals; `final` once the run is over
  delta() {
    const solo = this.mode === 'solo', D = emptyLifetime();
    D.runs = solo && this.ended ? 1 : 0; D.playtime = Math.round(this.t);
    D.xp = this.xp();
    if (solo) {
      D.bestScore = this.score; if (('bestScore_' + this.map) in D) D['bestScore_' + this.map] = this.score;
      D.bestWave = this.wave; D.bestKillsRun = this.kills;
    }
    D.bestCombo = this.bestCombo; D.longestShot = Math.round(this.longestShot * 10) / 10;
    D.kills = this.kills; D.headshots = this.headshots; D.airKills = this.airKills; D.deflectKills = this.deflectKills; D.executions = this.executions;
    for (const k in this.byWeapon) D[k] = this.byWeapon[k];
    D.bossKills = this.bossKills; D.bossMask = this.bossMask; D.perfectParries = this.perfectParries; D.pinatas = this.pinatas;
    D.shots = this.shots; D.hits = this.hits; D.maps = MAP_BITS[this.map] || 0;
    if (!solo) { D.ffaKills = this.kills; D.ffaDeaths = this.deaths; D.ffaMatches = this.finished ? 1 : 0; D.ffaWins = this.won ? 1 : 0; D.bestStreak = this.bestStreak; }
    return D;
  }
  xp() { return this.mode === 'solo' ? Math.round(this.score) : this.kills * 100 + (this.finished ? 150 : 0) + (this.won ? 600 : 0); }
}

// lifetime + a run in progress, for live achievement checks and the end-of-run screen
export function applyRun(L, R) { return mergeLifetimes(L, R.delta()); }
// ids that `L` (with run R) has earned but are not yet in L.ach
export function newAchievements(L, R) {
  const have = new Set(L.ach || []); const out = [];
  for (const a of ACHIEVEMENTS) if (!have.has(a.id) && a.test(L, R)) out.push(a.id);
  return out;
}
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
