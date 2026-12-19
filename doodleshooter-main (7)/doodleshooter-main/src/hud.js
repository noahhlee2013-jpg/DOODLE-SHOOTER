// DOM heads-up display drawn in "pen" style (multiplied over the paper canvas).
import { icon } from './uikit.js';
const WEAPON_ICON = { rifle: 'gun', shotgun: 'gun', sniper: 'scope', revolver: 'gun', katana: 'sword' };
const KILL_ICON = [[/headshot/i, 'head'], [/sliced|cleaved|executed|cut/i, 'sword'], [/sender|returned/i, 'ricochet'], [/airborne/i, 'wing'], [/parry|blocked/i, 'shield'], [/piñata|pinata/i, 'candy'], [/erased/i, 'skull'], [/cleared/i, 'check']];
// Everything here is called every frame, so each setter remembers what it last wrote and only
// touches the DOM when the value really changed: style and layout work stays off the frame.
export class HUD {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="scope" id="scope"><div class="mask"></div><div class="ring"></div><div class="cx"></div><div class="cy"></div><div class="dot"></div></div>
      <div class="focus-meter" id="focusmeter"><div class="fm-label">KATANA</div><div class="fm-tube"><div class="fm-fill" id="fmfill"></div><i class="fm-f1"></i><i class="fm-f2"></i><i class="fm-f3"></i></div><div class="fm-ready" id="fmready">READY</div></div>
      <div class="focus-mark" id="focusmark"><i></i><i></i><i></i><i></i></div>
      <div class="crosshair" id="crosshair"><i class="ch-t"></i><i class="ch-b"></i><i class="ch-l"></i><i class="ch-r"></i><i class="ch-dot"></i><i class="ch-ring"></i></div>
      <div class="grapple-ret" id="gret"></div><div class="gstam" id="gstam" hidden><i id="gstamfill"></i></div>
      <div class="hitmarker" id="hitmarker"><i></i><i></i></div>
      <div class="dmg-ind" id="dmg"></div>
      <div class="hud-tl"><div class="hcard scorecard"><span class="hlabel">SCORE</span><b id="score">0</b><div class="combowrap" id="combowrap"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" class="ctrack"/><circle cx="24" cy="24" r="20" class="cfill" id="cfill"/></svg><span id="combo"></span></div></div><div class="liverank" id="liverank"></div></div>
      <div class="hud-tr"><div class="hcard wavecard"><span class="hlabel">${icon('wave')} WAVE</span><b id="wave">1</b></div><div class="modifier" id="modifier"></div><div class="left">${icon('skull')} <b id="left">0</b> left</div><div class="timer" id="timer"></div><div class="pvpscore" id="pvpscore" hidden></div></div><div class="board" id="board" hidden></div>
      <div class="dnums" id="dnums"></div>
      <div class="bossbar" id="bossbar"><div class="bossname" id="bossname"></div><div class="bar big"><div class="fill red" id="bossfill"></div></div></div>
      <div class="hud-bl">
        <div class="health">${icon('heart', 'hpic')}<div class="bar"><div class="fill" id="hpfill"></div><i class="segs"></i></div><span id="hpnum">100</span></div>
        <div class="ammo"><b id="mag">30</b><span id="reserve">/120</span><span class="reloading" id="reloading"></span><span class="nades" id="nades" title="Grenades"></span></div>
        <div class="tally" id="tally"></div>
      </div>
      <div class="hud-br"><div class="slots" id="slots"></div><div class="weapon" id="weapon">Rifle</div><div class="hint" id="hint"></div></div>
      <div class="tip" id="tip"></div>
      <div class="message"><div class="msg-main" id="msg"></div><div class="msg-sub" id="msgsub"></div></div>
      <div class="killfeed" id="killfeed"></div>
      <div class="toasts" id="toasts"></div><div class="sfxs" id="sfxs"></div>
      <div class="fps" id="fps" hidden></div>
      <div class="screen" id="screen"><div class="panel" id="panel"></div></div>`;
    const q = (id) => root.querySelector('#' + id);
    this.el = { crosshair: q('crosshair'), gret: q('gret'), hitmarker: q('hitmarker'), dmg: q('dmg'), score: q('score'), combo: q('combo'), liverank: q('liverank'), wave: q('wave'), modifier: q('modifier'), left: q('left'), timer: q('timer'), hpfill: q('hpfill'), hpnum: q('hpnum'), mag: q('mag'), reserve: q('reserve'), reloading: q('reloading'), tally: q('tally'), weapon: q('weapon'), hint: q('hint'), slots: q('slots'), tip: q('tip'), msg: q('msg'), msgsub: q('msgsub'), killfeed: q('killfeed'), screen: q('screen'), panel: q('panel'), nades: q('nades'), scope: q('scope'), focusmark: q('focusmark'), focusmeter: q('focusmeter'), fmfill: q('fmfill'), bossbar: q('bossbar'), bossname: q('bossname'), bossfill: q('bossfill'), pvpscore: q('pvpscore'), board: q('board'), gstam: q('gstam'), gstamfill: q('gstamfill'), toasts: q('toasts'), fps: q('fps'), sfxs: q('sfxs'), dnums: q('dnums'), combowrap: q('combowrap'), cfill: q('cfill') };
    this._dn = [];
    this._msgT = 0; this._scope = false; this._nades = -1; this._pad = false; this.onDevice = null; this._fmShow = false; this._fmFrac = -1; this._fmReady = false; this._lastTally = -1; this._ads = false; this._mode = ''; this.onScreenClick = null; this._tipT = 0;
    this._c = {}; this._slotSig = []; this._toastQ = []; this._toastT = 0;
    this.el.screen.addEventListener('click', () => { if (this.onScreenClick) this.onScreenClick(); });
  }
  // write text / a style only when it changed since last time
  _text(key, el, v) { if (this._c[key] !== v) { this._c[key] = v; el.textContent = v; } }
  _style(key, el, prop, v) { if (this._c[key] !== v) { this._c[key] = v; el.style[prop] = v; } }
  // katana charge gauge: fills with katana kills, catches fire when a focus slash is ready
  setFocusMeter(show, frac, ready, label = 'KATANA') {
    const m = this.el.focusmeter;
    if (show !== this._fmShow) { this._fmShow = show; m.classList.toggle('on', show); }
    if (!show) return;
    if (label !== this._fmLabel) { this._fmLabel = label; m.querySelector('.fm-label').textContent = label; }
    const f = Math.max(0, Math.min(1, frac));
    if (Math.abs(f - (this._fmFrac ?? -1)) > 0.005) { this._fmFrac = f; this.el.fmfill.style.height = (f * 100).toFixed(1) + '%'; }
    if (ready !== this._fmReady) { this._fmReady = ready; m.classList.toggle('ready', ready); }
  }
  setGrenades(n) { if (n === this._nades) return; this._nades = n; let h = ''; for (let i = 0; i < n; i++) h += '<i></i>'; this.el.nades.innerHTML = h; }
  // control labels follow whatever you touched last
  setDevice(pad) { if (pad === this._pad) return; this._pad = pad; this.root.classList.toggle('pad', pad); if (this.onDevice) this.onDevice(pad); }
  key(action) {
    if (this._pad) return PAD_KEYS[action] || action;
    if (this.keyLabel) { const map = { confirm: 'jump', next: 'nextWeapon', block: 'aim', slide: 'crouch' }; return this.keyLabel(map[action] || action); }
    return KB_KEYS[action] || action;
  }
  setScope(on) { if (on === this._scope) return; this._scope = on; this.el.scope.classList.toggle('on', on); }
  setFocusMark(x, y) {
    const m = this.el.focusmark;
    if (x == null) { if (this._c.fm !== 0) { this._c.fm = 0; m.classList.remove('on'); } return; }
    if (this._c.fm !== 1) { this._c.fm = 1; m.classList.add('on'); }
    this._style('fmt', m, 'transform', `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`);
  }
  setSpread(px) { const v = (Math.round(px * 2) / 2).toFixed(1) + 'px'; if (this._c.spread !== v) { this._c.spread = v; this.el.crosshair.style.setProperty('--s', v); } }
  setCrosshairMode(mode) { this._mode = mode; this._applyCross(); }
  setAds(on) { if (on === this._ads) return; this._ads = on; this._applyCross(); }
  _applyCross() { this.el.crosshair.className = 'crosshair cs-' + (this._xs || 'cross') + ' ' + this._mode + (this._ads ? ' ads' : ''); }
  setCrosshairLook(style, color, size) { this._xs = style; this.el.crosshair.style.setProperty('--xh', color); this.el.crosshair.style.setProperty('--xhs', size); this._applyCross(); }
  setGrappleStamina(f) {
    const show = f < 0.995; if (this.el.gstam.hidden === show) this.el.gstam.hidden = !show;
    if (show) { this._style('gs', this.el.gstamfill, 'width', (f * 100).toFixed(0) + '%'); const low = f < 0.2; if (this._c.gsl !== low) { this._c.gsl = low; this.el.gstam.classList.toggle('low', low); } }
  }
  grappleTarget(state) { if (this._c.gret === state) return; this._c.gret = state; this.el.gret.className = 'grapple-ret' + (state === 1 ? ' on' : state === 2 ? ' on attached' : ''); }
  hitmarker(kill = false, crit = false) { const h = this.el.hitmarker; h.className = 'hitmarker' + (kill ? ' kill' : '') + (crit ? ' crit' : ''); void h.offsetWidth; h.classList.add('show'); }
  setAmmo(mag, reserve, magSize, reloading = false) {
    this._text('mag', this.el.mag, String(mag)); this._text('res', this.el.reserve, '/' + reserve); this._text('rl', this.el.reloading, reloading ? ' reloading…' : '');
    if (mag !== this._lastTally) { this._lastTally = mag; let s = ''; for (let i = 0; i < Math.min(mag, 40); i++) s += '<i></i>'; this.el.tally.innerHTML = s; }
  }
  setKatana() { this._text('mag', this.el.mag, '∞'); this._text('res', this.el.reserve, ''); this._text('rl', this.el.reloading, ''); if (this._lastTally !== -1) { this.el.tally.innerHTML = ''; this._lastTally = -1; } }
  // weapon list: rebuilt only when the selection or some ammo count actually moved
  setSlotsFrom(weapons, active) {
    const sig = this._slotSig; let same = sig.length === weapons.length * 3 + 1 && sig[0] === active;
    if (same) for (let i = 0; i < weapons.length; i++) { const w = weapons[i]; if (sig[1 + i * 3] !== (w.mag ?? -1) || sig[2 + i * 3] !== (w.reserve ?? -1) || sig[3 + i * 3] !== w.name) { same = false; break; } }
    if (same) return;
    sig.length = 0; sig.push(active); for (const w of weapons) sig.push(w.mag ?? -1, w.reserve ?? -1, w.name);
    this.el.slots.innerHTML = weapons.map((w, i) => { const ammo = w.isGun ? w.mag + '/' + w.reserve : '∞'; const empty = w.isGun && w.mag === 0 && w.reserve === 0; return `<div class="slot${i === active ? ' active' : ''}${empty ? ' empty' : ''}"><span class="num">${i + 1}</span>${icon(WEAPON_ICON[w.kind] || 'gun')}${w.name}<span class="sammo">${ammo}</span></div>`; }).join('');
  }
  setHealth(hp, max) {
    const f = Math.max(0, hp / max); this._style('hpw', this.el.hpfill, 'width', (f * 100).toFixed(1) + '%'); this._text('hpn', this.el.hpnum, String(Math.ceil(hp)));
    const low = f < 0.3; if (this._c.low !== low) { this._c.low = low; this.root.classList.toggle('low', low); }
  }
  setBoard(html) { const on = !!html; this.el.board.hidden = !on; if (on) this.el.board.innerHTML = html; }
  setPvpScore(html) { const on = !!html; this.el.pvpscore.hidden = !on; if (on) this.el.pvpscore.innerHTML = html; this.el.wave.parentElement.hidden = on; this.el.left.parentElement.hidden = on; }
  setWave(n, left) { this._text('wave', this.el.wave, String(n)); this._text('left', this.el.left, String(left)); }
  setModifier(text) { this._text('mod', this.el.modifier, text || ''); }
  setTimer(text) { this._text('timer', this.el.timer, text || ''); }
  setScore(score, combo) {
    const b = this.el.score, txt = score.toLocaleString('en-US');
    if (this._c.score !== txt) { this._c.score = txt; b.textContent = txt; b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    this._text('combo', this.el.combo, combo > 1 ? 'x' + combo : ''); const on = combo > 1; if (this._c.cw !== on) { this._c.cw = on; this.el.combowrap.classList.toggle('on', on); }
  }
  // the ring around the combo empties as its timer runs out
  setComboTimer(frac) { const v = (125.7 * (1 - Math.max(0, Math.min(1, frac)))).toFixed(0); if (this._c.cf !== v) { this._c.cf = v; this.el.cfill.style.strokeDashoffset = v; } }
  // floating damage numbers; hits on the same target within a blink add up into one number
  damageNumber(key, x, y, z, amount, crit, kill) {
    let n = null;
    for (const d of this._dn) if (d.t > 0 && d.key === key && d.age < 0.14) { n = d; break; }
    if (n) { n.amount += amount; n.crit = n.crit || crit; n.kill = n.kill || kill; n.age = Math.min(n.age, 0.04); n.t = Math.max(n.t, 0.7); }
    else {
      n = this._dn.find((d) => d.t <= 0);
      if (!n) { if (this._dn.length < 30) { const el = document.createElement('div'); el.className = 'dnum'; el.style.display = 'none'; this.el.dnums.appendChild(el); n = { el }; this._dn.push(n); } else n = this._dn.reduce((a, d) => (d.t < a.t ? d : a)); }
      n.key = key; n.x = x; n.y = y; n.z = z; n.amount = amount; n.crit = crit; n.kill = kill; n.age = 0; n.t = 0.75; n.vx = (Math.random() - 0.5) * 0.7; n.shown = '';
    }
    const txt = Math.round(n.amount) + (n.crit ? '!' : ''); const cls = 'dnum' + (n.crit ? ' crit' : '') + (n.kill ? ' kill' : '');
    if (n.el.textContent !== txt) n.el.textContent = txt; if (n.el.className !== cls) n.el.className = cls;
  }
  updateDamageNumbers(dt, project) {
    for (const n of this._dn) {
      if (n.t <= 0) continue; n.t -= dt; n.age += dt;
      if (n.t <= 0) { n.el.style.display = 'none'; continue; }
      const p = project(n.x + n.vx * n.age, n.y + 0.35 + n.age * 1.2, n.z);
      if (!p) { n.el.style.display = 'none'; continue; }
      if (n.el.style.display) n.el.style.display = '';
      const s = n.age < 0.09 ? 1.7 - n.age * 7.8 : 1;
      n.el.style.transform = `translate3d(${p.x.toFixed(0)}px, ${p.y.toFixed(0)}px, 0) translate(-50%, -50%) scale(${s.toFixed(2)})`; n.el.style.opacity = Math.min(1, n.t / 0.25).toFixed(2);
    }
  }
  setLiveRank(html) { if (this._c.lr !== html) { this._c.lr = html; this.el.liverank.innerHTML = html || ''; } }
  setWeapon(name, hint) { this.el.weapon.textContent = name; this.el.hint.textContent = hint || ''; }
  setBoss(name, frac) {
    if (frac == null) { if (this._c.boss !== false) { this._c.boss = false; this.el.bossbar.classList.remove('show'); } return; }
    if (this._c.boss !== true) { this._c.boss = true; this.el.bossbar.classList.add('show'); }
    this._text('bossn', this.el.bossname, name); this._style('bossf', this.el.bossfill, 'width', (Math.max(0, frac) * 100).toFixed(1) + '%');
  }
  setFps(text) { const on = !!text; if (this.el.fps.hidden === on) this.el.fps.hidden = !on; if (on) this._text('fps', this.el.fps, text); }
  // achievement / level-up pop-ups: one at a time, queued
  toast(title, name, desc = '', ic = '') { this._toastQ.push({ title, name, desc, ic }); if (this._toastT <= 0) this._nextToast(); }
  _nextToast() {
    const t = this._toastQ.shift(); if (!t) return;
    const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = `${t.ic ? `<div class="tbadge">${t.ic}</div>` : ''}<div><i>${t.title}</i><b>${t.name}</b>${t.desc ? `<span>${t.desc}</span>` : ''}</div>`;
    this.el.toasts.appendChild(d); this._toastT = 3.4; setTimeout(() => d.remove(), 3600);
  }
  // KLANG! style lettering that pops over the action
  sfx(text, big = false) {
    const d = document.createElement('div'); d.className = 'sfx' + (big ? ' huge' : ''); d.textContent = text;
    d.style.setProperty('--r', ((Math.random() - 0.5) * 22).toFixed(1) + 'deg'); d.style.left = (50 + (Math.random() - 0.5) * 14).toFixed(1) + '%'; d.style.top = (38 + (Math.random() - 0.5) * 8).toFixed(1) + '%';
    this.el.sfxs.appendChild(d); setTimeout(() => d.remove(), 760); while (this.el.sfxs.children.length > 3) this.el.sfxs.firstChild.remove();
  }
  tip(text, dur = 5) {
    if (this.tipsOff) return; this.el.tip.innerHTML = text; this.el.tip.classList.add('show'); this._tipT = dur; }
  message(main, sub = '', dur = 2.2) { const m = this.el.msg; m.textContent = main; m.classList.remove('show'); void m.offsetWidth; m.classList.add('show'); this.el.msgsub.textContent = sub; this._msgT = dur; }
  kill(text, pts) {
    let ic = ''; if (pts > 0) { let k = 'star'; for (const [re, n] of KILL_ICON) if (re.test(text)) { k = n; break; } ic = icon(k, 'kfic'); }
    const d = document.createElement('div'); d.innerHTML = pts > 0 ? `${ic}${text} <span class="pts">+${pts}</span>` : text; this.el.killfeed.appendChild(d);
    setTimeout(() => d.remove(), 1700); while (this.el.killfeed.children.length > 6) this.el.killfeed.firstChild.remove();
  }
  damageFrom(angle) { const i = document.createElement('i'); i.style.transform = `rotate(${(angle * 180 / Math.PI).toFixed(1)}deg)`; this.el.dmg.appendChild(i); setTimeout(() => i.remove(), 1000); }
  showScreen(html) { this.el.panel.innerHTML = html; this.el.screen.classList.add('show'); }
  hideScreen() { this.el.screen.classList.remove('show'); }
  get screenShown() { return this.el.screen.classList.contains('show'); }
  setGameplayVisible(v) { this.root.classList.toggle('nogame', !v); }
  update(dt) {
    if (this._msgT > 0) { this._msgT -= dt; if (this._msgT <= 0) { this.el.msg.classList.remove('show'); this.el.msgsub.textContent = ''; } }
    if (this._tipT > 0) { this._tipT -= dt; if (this._tipT <= 0) this.el.tip.classList.remove('show'); }
    if (this._toastT > 0) { this._toastT -= dt; if (this._toastT <= 0) this._nextToast(); }
  }
}

export const KB_KEYS = { fire: 'LMB', aim: 'RMB', block: 'RMB', jump: 'Space', sprint: 'Shift', slide: 'C', dash: 'C', grapple: 'Q', melee: 'F', reload: 'R', grenade: 'G', focus: 'LMB + RMB (or X)', next: 'Wheel', pause: 'Esc', confirm: 'Space', score: 'Tab' };
export const PAD_KEYS = { fire: 'R2', aim: 'L2', block: 'L2', jump: '✕', sprint: 'L3', slide: '○', dash: '○', grapple: 'L1', melee: 'R1', reload: '□', grenade: 'R3', focus: 'L2 + R2', next: '△', pause: 'Options', confirm: '✕', score: 'Create' };
export const CONTROLS_HTML = `
<div class="cols">
  <div><div class="colhead">Mouse + keyboard</div>
    <div><b>WASD</b> move &nbsp; <b>Mouse</b> look &nbsp; <b>Shift</b> sprint</div>
    <div><b>LMB</b> fire / slash &nbsp; <b>RMB</b> aim / block</div>
    <div><b>Space</b> jump (again on a wall = wall jump)</div>
    <div><b>Space</b> again in the air = double jump</div>
    <div><b>C / Ctrl</b> slide on the ground · dash in the air</div>
    <div><b>Q / E</b> grapple: tap to swing, hold to reel, jump to launch</div>
    <div><b>F</b> quick katana slash &nbsp; <b>R</b> reload &nbsp; <b>M</b> music</div>
    <div><b>G</b> grenade · hold to throw further</div>
    <div><b>Tab</b> scoreboard (online) &nbsp; <b>Esc</b> pause</div>
    <div><b>LMB + RMB</b> focus dash once the gauge is lit</div>
    <div><b>1-4 / wheel</b> rifle · shotgun · sniper · katana</div>
  </div>
  <div><div class="colhead">PS5 controller</div>
    <div><b>L stick</b> move &nbsp; <b>R stick</b> look &nbsp; <b>L3</b> sprint</div>
    <div><b>R2</b> fire / slash &nbsp; <b>L2</b> aim / block</div>
    <div><b>✕</b> jump &nbsp; <b>○</b> slide · air dash</div>
    <div><b>L1</b> grapple (hold to reel, ✕ to launch)</div>
    <div><b>L2 + R2</b> focus dash once the gauge is lit</div>
    <div><b>R1</b> quick katana slash, then back to your gun</div>
    <div><b>□</b> reload &nbsp; <b>△</b> next weapon</div>
    <div><b>R3 / d-pad up</b> grenade · hold to throw further</div>
    <div><b>Create</b> scoreboard (online) &nbsp; <b>Options</b> pause</div>
  </div>
</div>`;
