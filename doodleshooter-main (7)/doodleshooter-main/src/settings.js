// Every option in the game, its key bindings, and the two notebook pages that edit them.
// One list (SECTIONS) drives the page layout, saving, defaults and resets; main.js applies values.
import { icon } from './uikit.js';
import { QUALITY } from './perf.js';

const KEY = 'doodle_settings_v2', BKEY = 'doodle_binds_v2';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------------- options ----------------
const SW = (c) => `<i class="sw" style="background:${c}"></i>`;
export const SECTIONS = [
  { id: 'game', name: 'Gameplay', tab: '#f4d35e', icon: 'target', blurb: 'how the game feels in your hands', items: [
    { k: 'fov', label: 'Field of view', type: 'range', min: 70, max: 110, step: 1, def: 82, unit: '°', hint: 'how much of the page you see at once' },
    { k: 'sens', label: 'Mouse sensitivity', type: 'range', min: 25, max: 250, step: 5, def: 100, unit: '%' },
    { k: 'adsSens', label: 'Aiming sensitivity', type: 'range', min: 30, max: 150, step: 5, def: 100, unit: '%', hint: 'while aiming down sights or scoped in' },
    { k: 'invert', label: 'Invert vertical look', type: 'toggle', def: false },
    { k: 'sprintMode', label: 'Sprint', type: 'choice', def: 'hold', opts: [['hold', 'Hold'], ['toggle', 'Toggle']], hint: 'keyboard; controllers always toggle with L3' },
    { k: 'hitstop', label: 'Hit freeze & slow-mo', type: 'choice', def: 'full', opts: [['full', 'Full'], ['light', 'Light'], ['off', 'Off']], hint: 'the beat of stillness when a hit lands, and parry slow motion' },
  ] },
  { id: 'pad', name: 'Controller', tab: '#f6a6b2', icon: 'pad', blurb: 'PS5 DualSense or any standard gamepad', items: [
    { k: 'padSens', label: 'Stick look speed', type: 'range', min: 25, max: 250, step: 5, def: 100, unit: '%' },
    { k: 'deadzone', label: 'Stick deadzone', type: 'range', min: 4, max: 30, step: 1, def: 14, unit: '%', hint: 'raise it if your view drifts on its own' },
    { k: 'padInvert', label: 'Invert stick look', type: 'toggle', def: false },
    { k: 'vibration', label: 'Vibration', type: 'toggle', def: true },
  ] },
  { id: 'video', name: 'Video', tab: '#9ad0f5', icon: 'chart', blurb: 'frame rate and picture', items: [
    { k: 'quality', label: 'Graphics', type: 'choice', def: 'auto', opts: Object.entries(QUALITY).map(([k, q]) => [k, q.label]), hint: 'Auto moves the resolution to hold your monitor\'s refresh rate' },
    { k: 'vsync', label: 'V-Sync', type: 'choice', def: 'on', opts: [['on', 'On'], ['off', 'Off · uncapped']], hint: 'Off: the game runs uncapped for the lowest input lag' },
    { k: 'fpsCap', label: 'Frame-rate cap', type: 'choice', def: 0, opts: [[0, 'None'], [30, '30'], [60, '60'], [120, '120'], [144, '144'], [240, '240']], hint: 'a cap saves battery on laptops' },
    { k: 'showFps', label: 'Show FPS counter', type: 'toggle', def: false },
    { k: 'motion', label: 'Camera kicks', type: 'range', min: 0, max: 100, step: 5, def: 100, unit: '%', hint: 'field-of-view punches on sprint, dash, slashes and parries' },
    { k: 'bob', label: 'Camera bob', type: 'range', min: 0, max: 100, step: 5, def: 100, unit: '%' },
    { k: 'shake', label: 'Screen shake', type: 'range', min: 0, max: 150, step: 5, def: 100, unit: '%' },
  ] },
  { id: 'audio', name: 'Audio', tab: '#b8e0a8', icon: 'sparkle', blurb: 'everything you hear is made in code', items: [
    { k: 'master', label: 'Master volume', type: 'range', min: 0, max: 100, step: 1, def: 100, unit: '%' },
    { k: 'musicVol', label: 'Music volume', type: 'range', min: 0, max: 100, step: 1, def: 100, unit: '%' },
    { k: 'sfxVol', label: 'Effects volume', type: 'range', min: 0, max: 100, step: 1, def: 100, unit: '%' },
    { k: 'music', label: 'Play music', type: 'toggle', def: true, hint: 'one 8-bit theme per map · M toggles it in game' },
  ] },
  { id: 'hud', name: 'HUD', tab: '#f8c08a', icon: 'target', blurb: 'what is drawn over the action', items: [
    { k: 'hudScale', label: 'HUD size', type: 'range', min: 70, max: 140, step: 5, def: 100, unit: '%' },
    { k: 'xhStyle', label: 'Crosshair', type: 'choice', def: 'cross', opts: [['cross', 'Cross'], ['crossdot', 'Cross + dot'], ['dot', 'Dot'], ['circle', 'Circle'], ['t', 'T']] },
    { k: 'xhColor', label: 'Crosshair colour', type: 'choice', def: 'red', opts: [['red', SW('#d02030') + 'Red'], ['ink', SW('#1a30c0') + 'Ink'], ['black', SW('#2e3342') + 'Black'], ['orange', SW('#d9820f') + 'Orange'], ['green', SW('#1f8f4e') + 'Green']] },
    { k: 'xhSize', label: 'Crosshair size', type: 'range', min: 50, max: 200, step: 5, def: 100, unit: '%' },
    { k: 'dmgNums', label: 'Damage numbers', type: 'toggle', def: true },
    { k: 'killfeed', label: 'Kill feed', type: 'toggle', def: true },
    { k: 'liveRank', label: 'Live rank under the score', type: 'toggle', def: true },
    { k: 'tips', label: 'Tips & hints', type: 'toggle', def: true },
  ] },
  { id: 'paper', name: 'Notebook', tab: '#d4b8f0', icon: 'pen', blurb: 'the page it is all drawn on', items: [
    { k: 'pen', label: 'Pen', type: 'choice', def: 'blue', opts: [['blue', SW('#1a30c0') + 'Blue ballpoint'], ['black', SW('#262a36') + 'Black fineliner'], ['purple', SW('#5b2bb5') + 'Purple gel'], ['green', SW('#14775a') + 'Green'], ['teal', SW('#0e7490') + 'Teal']] },
    { k: 'paperStyle', label: 'Paper', type: 'choice', def: 'ruled', opts: [['ruled', 'Ruled'], ['graph', 'Graph'], ['dots', 'Dot grid'], ['legal', 'Legal pad'], ['blank', 'Blank']] },
    { k: 'margin', label: 'Red margin line', type: 'toggle', def: true },
    { k: 'grain', label: 'Paper grain', type: 'range', min: 0, max: 100, step: 5, def: 100, unit: '%' },
  ] },
  { id: 'comfort', name: 'Comfort', tab: '#a8e6e0', icon: 'heart', blurb: 'easier on the eyes', items: [
    { k: 'calm', label: 'Reduce screen flashes', type: 'toggle', def: false, hint: 'no inverted impact frames on perfect parries' },
    { k: 'hurtFx', label: 'Damage vignette', type: 'range', min: 0, max: 100, step: 5, def: 100, unit: '%', hint: 'the red scribble at the edges when you are hit' },
    { k: 'speedLines', label: 'Parry speed lines', type: 'toggle', def: true },
  ] },
];
export const PENS = { blue: [0.10, 0.19, 0.76, '#1a30c0'], black: [0.15, 0.16, 0.21, '#262a36'], purple: [0.36, 0.17, 0.71, '#5b2bb5'], green: [0.08, 0.47, 0.35, '#14775a'], teal: [0.05, 0.45, 0.56, '#0e7490'] };
const ALL = SECTIONS.flatMap((s) => s.items);
const DEFAULTS = Object.fromEntries(ALL.map((it) => [it.k, it.def]));

// ---------------- key bindings ----------------
// three slots per action; codes are KeyboardEvent.code, Mouse0-4, WheelUp/WheelDown
export const ACTION_GROUPS = [
  { id: 'move', name: 'Movement', icon: 'wing', actions: [['forward', 'Move forward'], ['back', 'Move back'], ['left', 'Strafe left'], ['right', 'Strafe right'], ['jump', 'Jump · wall jump · double jump'], ['sprint', 'Sprint'], ['crouch', 'Crouch / slide'], ['dash', 'Air dash'], ['grapple', 'Grapple (hold to reel in)']] },
  { id: 'fight', name: 'Combat', icon: 'sword', actions: [['fire', 'Fire / slash'], ['aim', 'Aim / katana guard'], ['reload', 'Reload'], ['melee', 'Quick katana slash'], ['grenade', 'Grenade (hold to throw further)']] },
  { id: 'weapons', name: 'Weapons', icon: 'gun', actions: [['slot1', 'Rifle', 'gun'], ['slot2', 'Shotgun', 'gun'], ['slot3', 'Sniper', 'scope'], ['slot4', 'Katana', 'sword'], ['nextWeapon', 'Next weapon'], ['prevWeapon', 'Previous weapon']] },
  { id: 'other', name: 'Menus & more', icon: 'door', actions: [['pause', 'Pause / menu'], ['score', 'Scoreboard (online)'], ['music', 'Music on / off'], ['confirm', 'Confirm in menus']] },
];
export const DEFAULT_BINDS = {
  forward: ['KeyW', 'ArrowUp', ''], back: ['KeyS', 'ArrowDown', ''], left: ['KeyA', 'ArrowLeft', ''], right: ['KeyD', 'ArrowRight', ''],
  jump: ['Space', '', ''], sprint: ['ShiftLeft', 'ShiftRight', ''], crouch: ['KeyC', 'ControlLeft', ''], dash: ['KeyX', 'AltLeft', ''], grapple: ['KeyQ', 'KeyE', 'Mouse1'],
  fire: ['Mouse0', '', ''], aim: ['Mouse2', '', ''], reload: ['KeyR', '', ''], melee: ['KeyF', 'KeyV', 'Mouse4'], grenade: ['KeyG', '', ''],
  slot1: ['Digit1', '', ''], slot2: ['Digit2', '', ''], slot3: ['Digit3', '', ''], slot4: ['Digit4', '', ''], nextWeapon: ['WheelDown', '', ''], prevWeapon: ['WheelUp', '', ''],
  pause: ['Escape', 'KeyP', ''], score: ['Tab', '', ''], music: ['KeyM', '', ''], confirm: ['Enter', '', ''],
};
const ACTION_NAME = Object.fromEntries(ACTION_GROUPS.flatMap((g) => g.actions.map((a) => [a[0], a[1]])));
const NAMES = { Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt', MetaLeft: 'L-Win', MetaRight: 'R-Win', Tab: 'Tab', Escape: 'Esc', Enter: 'Enter', Backspace: 'Bksp', CapsLock: 'Caps', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', WheelUp: 'Wheel up', WheelDown: 'Wheel down', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn' };
export function keyLabel(code) {
  if (!code) return '';
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
const isMouse = (c) => /^(Mouse|Wheel)/.test(c);

// ---------------- store ----------------
function load() {
  let v = {}; try { v = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { v = {}; }
  // carry over the options the game saved before this page existed
  const old = (k) => localStorage.getItem(k);
  if (v.sens == null && old('doodle_sens')) v.sens = Number(old('doodle_sens'));
  if (v.invert == null && old('doodle_invert')) v.invert = old('doodle_invert') === '1';
  if (v.music == null && old('doodle_music')) v.music = old('doodle_music') !== '0';
  if (v.quality == null && old('doodle_quality')) v.quality = old('doodle_quality');
  if (v.showFps == null && old('doodle_fps')) v.showFps = old('doodle_fps') === '1';
  if (v.calm == null && old('doodle_calm')) v.calm = old('doodle_calm') === '1';
  const out = { ...DEFAULTS };
  for (const it of ALL) { const x = v[it.k]; if (x == null) continue; if (it.type === 'range') out[it.k] = Math.max(it.min, Math.min(it.max, Number(x) || it.def)); else if (it.type === 'toggle') out[it.k] = !!x; else if (it.opts.some((o) => o[0] === x)) out[it.k] = x; }
  return out;
}
function loadBinds() {
  let b = {}; try { b = JSON.parse(localStorage.getItem(BKEY) || '{}') || {}; } catch (e) { b = {}; }
  const out = {}; for (const a in DEFAULT_BINDS) out[a] = Array.isArray(b[a]) ? [0, 1, 2].map((i) => (typeof b[a][i] === 'string' ? b[a][i] : '')) : DEFAULT_BINDS[a].slice();
  out.pause[0] = 'Escape'; return out;
}
export const settings = {
  values: load(), binds: loadBinds(), listeners: new Set(), tab: 'game', ctlMode: 'kb', note: '',
  get(k) { return this.values[k]; },
  set(k, v) { this.values[k] = v; this._save(); for (const f of this.listeners) f(k, v); },
  onChange(f) { this.listeners.add(f); },
  resetSection(id) { const s = SECTIONS.find((x) => x.id === id); if (!s) return; for (const it of s.items) this.set(it.k, it.def); },
  resetAll() { for (const it of ALL) this.set(it.k, it.def); },
  _save() { try { localStorage.setItem(KEY, JSON.stringify(this.values)); localStorage.setItem('doodle_music', this.values.music ? '1' : '0'); } catch (e) { /* storage blocked */ } },
  // one key does one thing: binding it here takes it off whatever had it before
  bind(action, slot, code) {
    this.note = '';
    if (code) for (const a in this.binds) for (let i = 0; i < 3; i++) if (this.binds[a][i] === code && !(a === action && i === slot)) { if (a === 'pause' && i === 0) return false; this.binds[a][i] = ''; this.note = `${keyLabel(code)} was on “${ACTION_NAME[a]}”, moved here`; }
    this.binds[action][slot] = code; this._saveBinds(); return true;
  },
  resetBinds(group = null) {
    for (const a in DEFAULT_BINDS) if (!group || ACTION_GROUPS.find((g) => g.id === group).actions.some((x) => x[0] === a)) this.binds[a] = DEFAULT_BINDS[a].slice();
    // defaults must not collide with keys moved elsewhere by hand
    const seen = new Map(); for (const a in this.binds) for (let i = 0; i < 3; i++) { const c = this.binds[a][i]; if (!c) continue; if (seen.has(c) && seen.get(c) !== a) this.binds[a][i] = ''; else seen.set(c, a); }
    this.note = ''; this._saveBinds();
  },
  _saveBinds() { try { localStorage.setItem(BKEY, JSON.stringify(this.binds)); } catch (e) { /* storage blocked */ } for (const f of this.listeners) f('binds', this.binds); },
  // the first key bound to an action, for prompts like "Hold Q to reel in"
  label(action) {
    if (action === 'focus') return `${this.label('aim')} + ${this.label('fire')} (or ${this.label('dash')})`;
    const b = this.binds[action]; if (!b) return action; const c = b.find((x) => x); return c ? keyLabel(c).replace(' click', '') : 'unbound';
  },
};

// ---------------- the notebook pages ----------------
function control(it, v) {
  if (it.type === 'range') {
    const pct = ((v - it.min) / (it.max - it.min) * 100).toFixed(1);
    return `<div class="nbrange"><input type="range" data-k="${it.k}" min="${it.min}" max="${it.max}" step="${it.step}" value="${v}" style="--p:${pct}%"><b class="val" data-v="${it.k}">${v}${it.unit || ''}</b>${v !== it.def ? `<button type="button" class="undo" data-undo="${it.k}" title="back to ${it.def}${it.unit || ''}">${icon('undo')}</button>` : ''}</div>`;
  }
  if (it.type === 'toggle') return `<label class="nbcheck"><input type="checkbox" data-k="${it.k}" ${v ? 'checked' : ''}><span class="box">${icon('check')}</span><em>${v ? 'on' : 'off'}</em></label>`;
  return `<div class="nbchoice">${it.opts.map(([val, lab]) => `<button type="button" class="${val === v ? 'on' : ''}" data-k="${it.k}" data-val="${esc(val)}">${lab}</button>`).join('')}</div>`;
}
const crossPreview = (v) => `<div class="xhprev"><div class="crosshair cs-${v.xhStyle}" style="--xh:${({ red: '#d02030', ink: '#1a30c0', black: '#2e3342', orange: '#d9820f', green: '#1f8f4e' })[v.xhColor]};--xhs:${v.xhSize / 100}"><i class="ch-t"></i><i class="ch-b"></i><i class="ch-l"></i><i class="ch-r"></i><i class="ch-dot"></i><i class="ch-ring"></i></div></div>`;
const paperPreview = (v) => `<div class="paperprev pp-${v.paperStyle}${v.margin ? ' margin' : ''}" style="--pen:${PENS[v.pen][3]}"><svg viewBox="0 0 120 70"><path d="M18 48c10-22 26-30 40-18s22 10 34-12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M30 56l10-6 8 6 10-8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="92" cy="18" r="7" fill="none" stroke="currentColor" stroke-width="2"/></svg></div>`;

// a two-page spread: contents on the left, the chosen section on the right, spiral binding between
export function settingsPage() {
  const v = settings.values, cur = SECTIONS.find((s) => s.id === settings.tab) || SECTIONS[0];
  const toc = SECTIONS.map((s, i) => `<button type="button" class="toc${s.id === cur.id ? ' on' : ''}" data-tab="${s.id}" style="--tab:${s.tab}">${icon(s.icon)}<span>${s.name}</span><i class="lead"></i><em>p.${i + 1}</em></button>`).join('');
  const rows = cur.items.map((it) => {
    let hint = it.hint || ''; if (it.k === 'quality') hint = ({ auto: 'moves the resolution to hold your monitor\'s refresh rate', high: 'full resolution, sharpest lines', balanced: 'a little softer, steadier', performance: 'fastest: lower resolution, fewer particles' })[v.quality];
    return `<div class="nbrow ${it.type}"><div class="nblabel"><span>${it.label}</span>${hint ? `<small>${hint}</small>` : ''}</div><div class="nbctl">${control(it, v[it.k])}</div></div>`;
  }).join('');
  const extra = cur.id === 'hud' ? crossPreview(v) : cur.id === 'paper' ? paperPreview(v) : '';
  return `<div class="spread">
    <div class="tabsx">${SECTIONS.map((s) => `<button type="button" class="dtab${s.id === cur.id ? ' on' : ''}" data-tab="${s.id}" style="--tab:${s.tab}">${s.name}</button>`).join('')}</div>
    <div class="leaf left"><div class="leafhead">Settings</div><div class="leafsub">contents</div>${toc}
      <div class="leaffoot"><button type="button" class="ink" data-reset="${cur.id}">${icon('undo')} Reset this page</button><button type="button" class="ink" data-reset="all">Reset everything</button></div></div>
    <div class="spiral"></div>
    <div class="leaf right"><div class="sechead"><mark style="--hl:${cur.tab}">${icon(cur.icon)} ${cur.name}</mark><small>${cur.blurb}</small></div>${extra}<div class="nbrows">${rows}</div><div class="saved">${icon('check')} saved on this device as you go</div></div>
  </div>`;
}
// listeners live on the wrapper, so the page can be redrawn in place without wiring anything again
export function wireSettings(wrap) {
  const redraw = () => { const panel = document.querySelector('#panel'); const top = panel ? panel.scrollTop : 0; wrap.innerHTML = settingsPage(); if (panel) panel.scrollTop = top; };
  wrap.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { settings.tab = t.dataset.tab; return redraw(); }
    const r = e.target.closest('[data-reset]'); if (r) { if (r.dataset.reset === 'all') settings.resetAll(); else settings.resetSection(r.dataset.reset); return redraw(); }
    const u = e.target.closest('[data-undo]'); if (u) { const it = ALL.find((x) => x.k === u.dataset.undo); settings.set(it.k, it.def); return redraw(); }
    const c = e.target.closest('button[data-val]'); if (c) { const it = ALL.find((x) => x.k === c.dataset.k); const val = it.opts.find((o) => String(o[0]) === c.dataset.val)[0]; settings.set(it.k, val); return redraw(); }
  });
  wrap.addEventListener('input', (e) => {
    const inp = e.target; if (!inp.matches('input[type=range][data-k]')) return;
    const it = ALL.find((x) => x.k === inp.dataset.k), v = Number(inp.value), out = wrap.querySelector(`[data-v="${it.k}"]`);
    if (out) out.textContent = v + (it.unit || ''); inp.style.setProperty('--p', ((v - it.min) / (it.max - it.min) * 100).toFixed(1) + '%');
    settings.set(it.k, v); if (it.k === 'xhSize') { const x = wrap.querySelector('.xhprev .crosshair'); if (x) x.style.setProperty('--xhs', v / 100); }
  });
  wrap.addEventListener('change', (e) => {
    const t = e.target; if (t.matches('input[type=checkbox][data-k]')) { settings.set(t.dataset.k, t.checked); redraw(); }
    else if (t.matches('input[type=range][data-k]')) redraw();
  });
}

// ---------------- controls page ----------------
const KB_ROWS = [
  ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'],
  ['Tab', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'],
  ['CapsLock', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter'],
  ['ShiftLeft', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'ShiftRight'],
  ['ControlLeft', 'AltLeft', 'Space', 'AltRight', 'ControlRight'],
];
const WIDE = { Tab: 1.5, CapsLock: 1.8, Enter: 1.8, ShiftLeft: 2.3, ShiftRight: 2.3, ControlLeft: 1.5, AltLeft: 1.3, Space: 6.5, AltRight: 1.3, ControlRight: 1.5, Backquote: 1 };
function keyboardMap(binds) {
  const owner = new Map(); for (const a in binds) for (const c of binds[a]) if (c) owner.set(c, a);
  const icFor = (a) => { for (const g of ACTION_GROUPS) for (const x of g.actions) if (x[0] === a) return x[2] || g.icon; return 'star'; };
  const key = (c) => { const a = owner.get(c); return `<span class="kk${a ? ' used' : ''}" data-code="${c}" data-act="${a || ''}" style="flex:${WIDE[c] || 1}" title="${a ? esc(ACTION_NAME[a]) : 'free'}"><b>${esc(keyLabel(c))}</b>${a ? icon(icFor(a)) : ''}</span>`; };
  const mouse = ['Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4', 'WheelUp', 'WheelDown'].map((c) => { const a = owner.get(c); return `<span class="mk${a ? ' used' : ''}" data-code="${c}" data-act="${a || ''}"><b>${esc(keyLabel(c))}</b><i>${a ? esc(ACTION_NAME[a]) : 'free'}</i></span>`; }).join('');
  return `<div class="kbmap">${KB_ROWS.map((r) => `<div class="kr">${r.map(key).join('')}</div>`).join('')}</div><div class="mousemap">${icon('target')}${mouse}</div>`;
}
// pad buttons drawn as little glyphs, PS5 style
const PADG = { x: '<i class="pg cross">✕</i>', o: '<i class="pg circle">○</i>', sq: '<i class="pg square">□</i>', tri: '<i class="pg tri">△</i>' };
const pb = (t) => `<i class="pb">${t}</i>`;
const PAD_ROWS = [
  ['Move', pb('L') + ' stick'], ['Look', pb('R') + ' stick'], ['Sprint (toggle)', pb('L3')], ['Fire / slash', pb('R2')], ['Aim / guard', pb('L2')],
  ['Jump', PADG.x], ['Slide · air dash', PADG.o], ['Reload', PADG.sq], ['Next weapon', PADG.tri + ' or ' + pb('→')], ['Previous weapon', pb('←')], ['Grapple', pb('L1')],
  ['Quick slash', pb('R1')], ['Grenade', pb('R3') + ' or ' + pb('↑')], ['Focus dash', pb('L2') + '+' + pb('R2')], ['Scoreboard', pb('Create')], ['Pause', pb('Options')],
];
// one sheet: every action at once, each with its keys as chips (click to change, × to clear, + to add)
export function controlsPage(listen = null) {
  const pad = settings.ctlMode === 'pad', b = settings.binds;
  const chips = (a) => {
    const out = []; let free = -1;
    for (let i = 0; i < 3; i++) {
      const c = b[a][i], on = listen && listen.a === a && listen.i === i;
      if (!c && !on) { if (free < 0) free = i; continue; }
      const locked = a === 'pause' && i === 0;
      out.push(`<span class="chip${isMouse(c) ? ' mouse' : ''}${locked ? ' locked' : ''}${on ? ' listening' : ''}"><button type="button" class="kc" ${locked ? 'disabled title="Esc always opens the menu"' : `data-bind="${a}:${i}" title="click, then press the new key"`}>${on ? 'press a key…' : (isMouse(c) ? icon('target') : '') + esc(keyLabel(c))}</button>${locked || on ? '' : `<button type="button" class="x" data-clear="${a}:${i}" title="remove">×</button>`}</span>`);
    }
    if (free >= 0 && !(listen && listen.a === a)) out.push(`<button type="button" class="kc add" data-bind="${a}:${free}" title="add another key">+</button>`);
    return out.join('');
  };
  const card = (g) => `<div class="ccard${g.id === 'weapons' ? ' wcard' : ''}"><div class="cch">${icon(g.icon)}<b>${g.name}</b><button type="button" class="ink mini" data-breset="${g.id}" title="put this card back to the default keys">${icon('undo')}</button></div>
    ${g.actions.map(([a, name, ic], n) => `<div class="crow${listen && listen.a === a ? ' active' : ''}" data-row="${a}">${g.id === 'weapons' && ic ? `<span class="wpn">${icon(ic)}<em>${n + 1}</em></span>` : ''}<span class="cname">${name}</span><span class="chips">${chips(a)}</span></div>`).join('')}</div>`;
  const G = Object.fromEntries(ACTION_GROUPS.map((g) => [g.id, g]));
  const note = listen ? `<b>${esc(ACTION_NAME[listen.a])}:</b> press any key, mouse button or scroll the wheel · <kbd>Esc</kbd> cancels · <kbd>Backspace</kbd> clears` : settings.note ? esc(settings.note) : 'Click a key to change it · <b>+</b> adds a second or third key · hover an action to find it on the keyboard';
  return `<div class="sheet${pad ? ' padmode' : ''}">
    <div class="rings"></div>
    <div class="sheethead"><div class="leafhead">Controls</div>
      <div class="seg"><button type="button" class="${pad ? '' : 'on'}" data-cmode="kb">${icon('target')} Keyboard &amp; mouse</button><button type="button" class="${pad ? 'on' : ''}" data-cmode="pad">${icon('pad')} Controller</button></div>
      ${pad ? '' : `<button type="button" class="ink" data-breset="all">${icon('undo')} Reset all keys</button>`}</div>
    ${pad ? `<div class="padgrid">${PAD_ROWS.map(([n, k]) => `<div class="crow"><span class="cname">${n}</span><span class="padk">${k}</span></div>`).join('')}</div><div class="hint padhint">${icon('gear')} Stick speed, deadzone, invert and vibration are under <b>Settings → Controller</b>. Plug in a controller and press any button to switch to it.</div>`
    : `<div class="bindnote${listen ? ' live' : settings.note ? ' moved' : ''}" id="bindnote">${listen ? icon('pen') : settings.note ? icon('undo') : icon('sparkle')}<span>${note}</span></div>
    <div class="cgrid"><div class="ccol">${card(G.move)}${card(G.other)}</div><div class="ccol">${card(G.weapons)}${card(G.fight)}</div></div>
    <div class="kbhead">${icon('pen')} your keyboard <small>keys in use are inked in · hover an action above to light up its keys</small></div>${keyboardMap(b)}`}
  </div>`;
}
export function wireControls(wrap) {
  let listen = null;
  const redraw = () => { const panel = document.querySelector('#panel'); const top = panel ? panel.scrollTop : 0; wrap.innerHTML = controlsPage(listen); if (panel) panel.scrollTop = top; };
  const block = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const stop = () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onMouse, true); window.removeEventListener('wheel', onWheel, { capture: true }); window.removeEventListener('contextmenu', block, true); };
  const finish = (code) => { stop(); const l = listen; listen = null; if (l && code !== undefined) settings.bind(l.a, l.i, code); if (wrap.isConnected) redraw(); };
  const onKey = (e) => { block(e); if (e.code === 'Escape') return finish(undefined); if (e.code === 'Backspace' || e.code === 'Delete') return finish(''); finish(e.code); };
  const onMouse = (e) => { if (!wrap.isConnected) return finish(undefined); if (performance.now() - listen.t < 180) return; block(e); finish('Mouse' + e.button); };
  const onWheel = (e) => { block(e); finish(e.deltaY > 0 ? 'WheelDown' : 'WheelUp'); };
  wrap.addEventListener('click', (e) => {
    const t = e.target.closest('[data-cmode]'); if (t) { settings.ctlMode = t.dataset.cmode; settings.note = ''; return redraw(); }
    const x = e.target.closest('[data-clear]'); if (x && !listen) { const [a, i] = x.dataset.clear.split(':'); settings.bind(a, Number(i), ''); return redraw(); }
    const r = e.target.closest('[data-breset]'); if (r) { settings.resetBinds(r.dataset.breset === 'all' ? null : r.dataset.breset); return redraw(); }
    const k = e.target.closest('[data-bind]'); if (k && !listen) {
      const [a, i] = k.dataset.bind.split(':'); listen = { a, i: Number(i), t: performance.now() }; redraw();
      window.addEventListener('keydown', onKey, true); window.addEventListener('mousedown', onMouse, true); window.addEventListener('wheel', onWheel, { capture: true, passive: false }); window.addEventListener('contextmenu', block, true);
    }
  });
  // hovering a row lights up its keys on the keyboard drawing
  wrap.addEventListener('mouseover', (e) => { const row = e.target.closest('[data-row]'); const a = row ? row.dataset.row : null; for (const el of wrap.querySelectorAll('.kk, .mk')) el.classList.toggle('hl', !!a && el.dataset.act === a); });
  return stop;
}
