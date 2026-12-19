// Menu screens around the game: the all-time leaderboard, player profiles with achievements, the
// account panel (sign in, create, rename, sign out, delete), settings and controls. Everything
// renders into the HUD's paper panel. Network reads happen here only, never during play.
import { account, CATEGORIES, NAME_RE, friendlyAuthError } from './account.js';
import { ACHIEVEMENTS, BOSS_BITS, levelInfo, fmt, kd, achProgress } from './stats.js';
import { icon, avatar, scribble } from './uikit.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) + '%' : '—');
export const hm = (s) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m`; };
const BOSS_NAMES = { boss: 'Doodler', eraser: 'Eraser', inkblot: 'Inkblot' };
const WEAPONS = [['rifleKills', 'Rifle', 'gun'], ['shotgunKills', 'Shotgun', 'gun'], ['sniperKills', 'Sniper', 'scope'], ['katanaKills', 'Katana', 'sword'], ['grenadeKills', 'Blasts', 'bomb']];
const CAT_ICON = { score: 'star', wave: 'wave', kills: 'skull', wins: 'trophy', kd: 'target', level: 'sparkle' };
// achievements tied to a map only show while that map is in the game
export const achievementsFor = (levels) => ACHIEVEMENTS.filter((a) => !a.req || levels.some((l) => l.key === a.req));

export function formatValue(cat, v) {
  if (cat === 'kd') return (v || 0).toFixed(2);
  if (cat === 'level') return 'Lv ' + levelInfo(v || 0).level;
  if (cat === 'wave') return 'wave ' + fmt(v || 0);
  return fmt(v || 0);
}
export function levelBadge(xp) { return `<span class="lv">Lv ${levelInfo(xp || 0).level}</span>`; }
export function xpBar(xp, wide = false) {
  const L = levelInfo(xp || 0);
  return `<div class="xpbar${wide ? ' wide' : ''}"><i style="width:${(L.frac * 100).toFixed(1)}%"></i><span>${fmt(L.into)} / ${fmt(L.need)} XP to level ${L.level + 1}</span></div>`;
}
// a stat tile: icon, big value, label
export const statCard = (ic, value, label, cls = '') => `<div class="scard ${cls}">${icon(ic)}<b>${value}</b><span>${label}</span></div>`;
// an achievement tile, with a progress bar while it is locked
export function achTile(a, L, got) {
  const pr = got ? null : achProgress(a, L);
  const bar = pr ? `<div class="aprog"><i style="width:${(pr[0] / pr[1] * 100).toFixed(1)}%"></i><em>${fmt(pr[0])} / ${fmt(pr[1])}</em></div>` : '';
  return `<div class="ach${got ? ' got' : ''}" title="${esc(a.desc)}"><div class="abadge">${icon(got ? a.icon : 'lock')}</div><div class="atext"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span>${bar}</div></div>`;
}
// the locked achievements you are closest to
export function nextUp(L, levels, n = 3) {
  const have = new Set(L.ach || []);
  return achievementsFor(levels).filter((a) => !have.has(a.id) && a.prog).map((a) => { const [c, g] = achProgress(a, L); return { a, f: c / g }; }).filter((x) => x.f < 1).sort((x, y) => y.f - x.f).slice(0, n).map((x) => x.a);
}

export class MetaUI {
  constructor({ hud, levels, onBack, onAccountChange, settings }) {
    this.hud = hud; this.levels = levels; this.onBack = onBack; this.onAccountChange = onAccountChange; this.settings = settings;
    this.view = null; this.arg = null; this.lb = { cat: 'score', map: '' }; this.acctTab = 'signin'; this.status = ''; this._busy = false; this._gen = 0; this._stack = [];
    this._lastState = account.state;
    account.on(() => {
      if (this.view === 'account' && account.state !== this._lastState && !this._busy) this._render('account');
      this._lastState = account.state; if (this.onAccountChange) this.onAccountChange();
    });
  }
  get isOpen() { return !!this.view; }
  close() { if (this._stopCtl) { this._stopCtl(); this._stopCtl = null; } this.view = null; this._gen++; this._stack = []; }
  // open from the main menu (Back returns there), go deeper (Back returns to this screen), or step back
  open(view, arg = null) { this._stack = []; this._render(view, arg); }
  go(view, arg = null) { if (this.view) this._stack.push({ view: this.view, arg: this.arg }); this._render(view, arg); }
  back() { const prev = this._stack.pop(); if (prev) this._render(prev.view, prev.arg); else { this.close(); this.onBack(); } }

  _render(view, arg = null) {
    if (this._stopCtl) { this._stopCtl(); this._stopCtl = null; }
    if (view !== this.view) this.status = '';
    this.view = view; this.arg = arg; const gen = ++this._gen;
    const html = view === 'leaders' ? this._leadersHTML() : view === 'profile' ? '<div id="prof" class="loading">Loading…</div>' : view === 'settings' ? this._settingsHTML() : view === 'controls' ? this._controlsHTML() : this._accountHTML();
    this.hud.showScreen(`<div class="meta v-${view}" id="meta">${html}</div>`);
    this.hud.el.panel.scrollTop = 0;
    const box = this.hud.el.panel.querySelector('#meta');
    box.addEventListener('click', (e) => { e.stopPropagation(); this._click(e); });
    box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target.matches('input')) { const f = e.target.closest('[data-form]'); const b = f && f.querySelector('button[data-act].primary'); if (b) b.click(); } if (e.key === 'Escape') this.back(); });
    if (view === 'leaders') this._loadLeaders(gen);
    if (view === 'profile') this._loadProfile(gen, arg);
    if (view === 'settings' && this.settings) this.settings.wire(box.querySelector('#nbwrap'));
    if (view === 'controls' && this.settings) this._stopCtl = this.settings.wireControls(box.querySelector('#nbwrap'));
    if (view === 'account') {
      const nb = box.querySelector('#aName'), av = box.querySelector('#aAvatar');
      if (nb && av) nb.addEventListener('input', () => { av.innerHTML = avatar(nb.value.trim() || '?', 76); });
      const first = box.querySelector('input'); if (first) setTimeout(() => first.focus(), 30);
    }
  }
  _q(sel) { return this.hud.el.panel.querySelector(sel); }
  _setStatus(t, ok = false) { this.status = t; const el = this._q('#mstatus'); if (el) { el.textContent = t; el.classList.toggle('ok', ok); } }
  _head(title, sub, ic) { return `<div class="mhead">${ic ? icon(ic, 'hicon') : ''}<div><h1>${title}</h1>${scribble(420)}${sub ? `<h2>${sub}</h2>` : ''}</div></div>`; }
  _backRow(extra = '') { return `<div class="row foot"><button type="button" class="alt" data-act="back">${icon('door')} Back</button>${extra}</div>`; }

  async _click(e) {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const act = b.dataset.act, v = b.dataset.v;
    if (act === 'back') return this.back();
    if (act === 'cat') { this.lb.cat = v; if (v !== 'score') this.lb.map = ''; return this._render('leaders'); }
    if (act === 'map') { this.lb.map = v; return this._render('leaders'); }
    if (act === 'player') return this.go('profile', v);
    if (act === 'me') return this.go('profile', null);
    if (act === 'account') return this.go('account');
    if (act === 'leaders') return this.go('leaders');
    if (act === 'tab') { this.acctTab = v; this.status = ''; return this._render('account'); }
    if (act === 'retry') { this._setStatus('Connecting…'); await account.init(); return this._render('account'); }
    const val = (id) => { const el = this._q('#' + id); return el ? el.value : ''; };
    const run = async (fn, okMsg = '') => {
      if (this._busy) return; this._busy = true; for (const x of this.hud.el.panel.querySelectorAll('#meta button')) x.disabled = true; this._setStatus('Working…');
      try { await fn(); this._busy = false; this.status = okMsg; this._render(this.view, this.arg); if (okMsg) this._setStatus(okMsg, true); }
      catch (err) { console.warn(err); this._busy = false; for (const x of this.hud.el.panel.querySelectorAll('#meta button')) x.disabled = false; this._setStatus(friendlyAuthError(err)); }
    };
    if (act === 'signin') return run(() => account.signIn(val('aEmail'), val('aPass')));
    if (act === 'signup') {
      const name = val('aName').trim(); if (!NAME_RE.test(name)) return this._setStatus('Names are 3-16 letters, numbers or _');
      if (val('aPass').length < 6) return this._setStatus('Use a password of at least 6 characters.');
      return run(() => account.signUp(val('aEmail'), val('aPass'), name));
    }
    if (act === 'google') return run(() => account.google());
    if (act === 'reset') { if (!val('aEmail').trim()) return this._setStatus('Type your email above first.'); return run(() => account.resetPassword(val('aEmail')), 'Password reset email sent. Check your inbox.'); }
    if (act === 'claim') { const name = val('aName').trim(); if (!NAME_RE.test(name)) return this._setStatus('Names are 3-16 letters, numbers or _'); return run(() => account.claimName(name), 'Name saved.'); }
    if (act === 'signout') return run(() => account.signOut());
    if (act === 'delete') {
      if (val('aDel').trim() !== account.name) return this._setStatus('Type your name exactly to confirm.');
      return run(() => account.deleteAccount(), 'Account deleted.');
    }
  }

  // ---------------- leaderboard ----------------
  _leadersHTML() {
    const { cat, map } = this.lb; const local = !account.online || account.state === 'offline';
    const tabs = CATEGORIES.map((c) => `<button type="button" class="tab${c.key === cat ? ' on' : ''}" data-act="cat" data-v="${c.key}">${icon(CAT_ICON[c.key])}<span>${c.label}</span></button>`).join('');
    const maps = cat === 'score' && this.levels.length > 1 ? `<div class="tabs small"><button type="button" class="tab${!map ? ' on' : ''}" data-act="map" data-v="">All maps</button>${this.levels.map((l) => `<button type="button" class="tab${map === l.key ? ' on' : ''}" data-act="map" data-v="${l.key}">${esc(l.name)}</button>`).join('')}</div>` : '';
    const c = CATEGORIES.find((x) => x.key === cat);
    const sub = local ? (account.cloud ? 'Offline right now · showing this device\'s records' : 'Your records on this device') : 'All-time · every player';
    return `${this._head('Leaderboard', sub, 'trophy')}
      <div class="tabs cats">${tabs}</div>${maps}
      ${c.note ? `<div class="hint">${esc(c.note)}</div>` : ''}
      <div id="lbbody"><div class="hint pad">${icon('pen', 'spin')} Loading…</div></div>
      <div class="lbme" id="lbme"></div>
      ${this._backRow(`<button type="button" data-act="me">${icon('user')} Your profile</button>${account.cloud && !account.signedIn ? `<button type="button" class="primary" data-act="account">${icon('pen')} Sign in</button>` : ''}`)}`;
  }
  async _loadLeaders(gen) {
    const { cat, map } = this.lb; const c = CATEGORIES.find((x) => x.key === cat); const field = c.field(map);
    const body = () => (gen === this._gen ? this._q('#lbbody') : null), meEl = () => (gen === this._gen ? this._q('#lbme') : null);
    const mine = account.stats[field] || 0;
    const sub = (r) => cat === 'score' ? `wave ${r.wave} · ${fmt(r.kills)} kills` : cat === 'wave' ? `${fmt(r.score)} best` : cat === 'kills' ? `${fmt(r.score)} best score` : cat === 'wins' ? `${r.matches} matches · ${pct(r.wins, r.matches)}` : cat === 'kd' ? `${r.matches} matches` : `${fmt(r.value)} XP · ${r.ach} badges`;
    if (account.online && account.state !== 'offline') {
      try {
        const rows = await account.top(field, 50); const el = body(); if (!el) return;
        // ties share a place
        let rank = 0; rows.forEach((r, i) => { if (i === 0 || rows[i - 1].value !== r.value) rank = i + 1; r.rank = rank; });
        if (!rows.length) { el.innerHTML = `<div class="empty">${icon('trophy')}<b>Nobody here yet</b><span>Be the first name on this board.</span></div>`; }
        else {
          const pod = [rows[1], rows[0], rows[2]].map((r, k) => r ? `<div class="pod p${r.rank <= 3 ? r.rank : 3}${r.uid === account.uid ? ' me' : ''}" data-act="player" data-v="${esc(r.uid)}">${r.rank === 1 ? icon('crown', 'crownic') : ''}<div class="pav">${avatar(r.name, k === 1 ? 92 : 72)}</div><b class="pname">${esc(r.name)}</b>${levelBadge(r.xp)}<div class="pval">${formatValue(cat, r.value)}</div><div class="pstep"><span>${r.rank}</span></div></div>` : '<div class="pod empty"></div>').join('');
          const list = rows.slice(3).map((r) => `<div class="lbrow link${r.uid === account.uid ? ' me' : ''}" data-act="player" data-v="${esc(r.uid)}"><span class="rk">${r.rank}</span>${avatar(r.name, 34)}<span class="nm"><b>${esc(r.name)}</b> ${levelBadge(r.xp)}<i>${sub(r)}</i></span><span class="val">${formatValue(cat, r.value)}</span></div>`).join('');
          el.innerHTML = `<div class="podium">${pod}</div>${list ? `<div class="lbrows">${list}</div>` : ''}`;
        }
        const me = meEl(); if (!me) return;
        if (mine > 0) {
          me.innerHTML = '<span class="hint">Checking your rank…</span>';
          const [rank, total] = await Promise.all([account.rankOf(field, mine), account.total(field)]); const m2 = meEl(); if (!m2) return;
          const pctTop = Math.max(1, Math.ceil(rank / Math.max(total, rank) * 100));
          m2.innerHTML = account.signedIn
            ? `<div class="mepin">${avatar(account.name, 40)}<div><b>${esc(account.name)}</b><span>you · top ${pctTop}%</span></div><div class="merank">#${fmt(rank)}<i>of ${fmt(Math.max(total, rank))}</i></div><div class="meval">${formatValue(cat, mine)}</div></div>`
            : `<div class="mepin guest">${icon('user')}<div><b>Your best here: ${formatValue(cat, mine)}</b><span>would place #${fmt(rank)} · <a data-act="account">sign in</a> to put it on the board</span></div></div>`;
        } else me.innerHTML = account.signedIn ? '<span class="hint">You are not on this board yet. Go earn a spot.</span>' : (account.cloud ? `<span class="hint"><a data-act="account">Sign in</a> to get on the board.</span>` : '');
        return;
      } catch (e) { console.warn('[meta] leaderboard failed', e); const el = body(); if (el) el.innerHTML = `<div class="empty">${icon('globe')}<b>Could not load the board</b><span>${esc(friendlyAuthError(e))}</span></div>`; }
    }
    // local records: runs on this device for run-based boards, your lifetime numbers otherwise
    const el = body(); if (!el) return;
    const keyFor = { score: 's', wave: 'w', kills: 'k' }[cat];
    if (keyFor) {
      let runs = []; for (const l of this.levels) if (!map || map === l.key) runs.push(...account.localRuns(l.key).map((r) => ({ ...r, map: l.name })));
      runs.sort((a, b) => b[keyFor] - a[keyFor]); runs = runs.filter((r) => r[keyFor] > 0).slice(0, 25);
      el.innerHTML = runs.length ? `<div class="lbrows">${runs.map((r, i) => `<div class="lbrow${i === 0 ? ' best' : ''}"><span class="rk">${i === 0 ? icon('crown') : i + 1}</span>${icon(i === 0 ? 'star' : 'pen', 'rowic')}<span class="nm"><b>${esc(r.map)}</b><i>${new Date(r.d).toLocaleDateString()} · wave ${r.w} · ${r.k} kills</i></span><span class="val">${formatValue(cat, r[keyFor])}</span></div>`).join('')}</div>`
        : `<div class="empty">${icon('pen')}<b>No runs yet</b><span>Your best runs on this device show up here.</span></div>`;
      const me = meEl(); if (me) me.innerHTML = account.cloud ? '' : `<span class="hint">Online rankings need accounts turned on (see the README).</span>`;
    } else {
      el.innerHTML = `<div class="lbrows"><div class="lbrow me"><span class="rk">1</span>${avatar(account.name || 'You', 34)}<span class="nm"><b>${esc(account.name || 'You')}</b> ${levelBadge(account.stats.xp)}</span><span class="val">${formatValue(cat, mine)}</span></div></div>`;
      const me = meEl(); if (me) me.innerHTML = account.cloud ? '' : '<span class="hint">Online rankings need accounts turned on (see the README).</span>';
    }
  }

  // ---------------- profiles ----------------
  async _loadProfile(gen, uid) {
    let p = null; const self = !uid || uid === account.uid;
    if (self) p = { ...account.stats, name: account.name || (account.cloud ? 'Guest' : 'You') };
    else { try { p = await account.profileOf(uid); } catch (e) { p = null; } }
    if (gen !== this._gen) return; const el = this._q('#prof'); if (!el) return;
    el.classList.remove('loading');
    if (!p) { el.innerHTML = `${this._head('Profile', '', 'user')}<div class="empty">${icon('user')}<b>That player could not be found</b></div>${this._backRow()}`; return; }
    el.innerHTML = profileHTML(p, self, this.levels);
    // where they stand on the main board
    if (account.online && account.state !== 'offline' && p.bestScore > 0) {
      try { const [r, t] = await Promise.all([account.rankOf('bestScore', p.bestScore), account.total('bestScore')]); const rk = gen === this._gen && this._q('#prank'); if (rk) rk.innerHTML = `${icon('trophy')} #${fmt(r)} of ${fmt(Math.max(t, r))} all-time`; } catch (e) { /* offline */ }
    }
  }

  // ---------------- settings & controls ----------------
  _settingsHTML() { return `<div class="nbwrap" id="nbwrap">${this.settings.page()}</div>${this._backRow()}`; }
  _controlsHTML() { return `<div class="nbwrap" id="nbwrap">${this.settings.controls()}</div>${this._backRow()}`; }

  // ---------------- account ----------------
  _accountHTML() {
    const st = account.state, s = esc(this.status);
    const status = `<div class="status" id="mstatus">${s}</div>`;
    if (st === 'local') return `${this._head('Accounts', 'not set up on this copy of the game', 'user')}
      <div class="card note">${icon('globe')}<div>Accounts and the global leaderboard run on Firebase. Whoever hosts this game adds a Firebase project in <b>src/firebase-config.js</b> (or the config line at the top of the one-file <b>index.html</b>). The README walks through it. Until then your stats, achievements and best runs are saved on this device.</div></div>${this._backRow()}`;
    if (st === 'loading') return `${this._head('Account', 'connecting…', 'user')}${status}${this._backRow()}`;
    if (st === 'offline') return `${this._head('Account', 'offline', 'user')}<div class="card note">${icon('globe')}<div>${esc(account.error || 'The account service could not be reached.')} Your runs are kept and will sync when you are back.</div></div>${status}${this._backRow('<button type="button" class="primary" data-act="retry">Try again</button>')}`;
    if (st === 'needsName') return `${this._head('Pick a name', 'this is how you show up on the leaderboard', 'pen')}
      <div class="acard" data-form><div class="aav" id="aAvatar">${avatar('?', 76)}</div><div class="form">
      <label>Name <input type="text" id="aName" maxlength="16" autocomplete="nickname" placeholder="3-16 letters, numbers, _"></label>
      <div class="hint">Your doodle face comes from your name. Stats you earned here as a guest move into your account.</div>
      <div class="row"><button type="button" class="primary" data-act="claim">${icon('check')} Save name</button><button type="button" class="alt" data-act="signout">Sign out</button></div></div></div>${status}`;
    if (st === 'signed' && account.profile) {
      const p = account.profile, L = levelInfo(p.xp);
      return `${this._head('Account', account.email ? 'signed in as ' + esc(account.email) : 'signed in', 'user')}
        <div class="acard"><div class="aav">${avatar(p.name, 96)}</div><div class="ainfo"><div class="aname">${esc(p.name)} ${levelBadge(p.xp)}</div>${xpBar(p.xp)}
          <div class="row left"><button type="button" data-act="me">${icon('medal')} Profile &amp; achievements</button><button type="button" data-act="leaders">${icon('trophy')} Leaderboard</button></div></div></div>
        <div class="acard" data-form><div class="aav" id="aAvatar">${avatar(p.name, 76)}</div><div class="form"><label>Change name <input type="text" id="aName" maxlength="16" value="${esc(p.name)}" autocomplete="nickname"></label><div class="row left"><button type="button" class="primary" data-act="claim">${icon('pen')} Rename</button><button type="button" class="alt" data-act="signout">Sign out</button></div></div></div>
        <details class="danger"><summary>Delete account</summary><div class="form" data-form><div class="hint">This erases your profile, stats and leaderboard places for good. Type <b>${esc(p.name)}</b> to confirm.</div><input type="text" id="aDel" autocomplete="off"><button type="button" class="primary warn" data-act="delete">Delete forever</button></div></details>
        ${status}${this._backRow()}`;
    }
    const tab = this.acctTab;
    const tabs = `<div class="tabs"><button type="button" class="tab${tab === 'signin' ? ' on' : ''}" data-act="tab" data-v="signin">${icon('door')}<span>Sign in</span></button><button type="button" class="tab${tab === 'signup' ? ' on' : ''}" data-act="tab" data-v="signup">${icon('sparkle')}<span>Create account</span></button></div>`;
    const form = tab === 'signup'
      ? `<div class="acard" data-form><div class="aav" id="aAvatar">${avatar('?', 76)}</div><div class="form"><label>Name <input type="text" id="aName" maxlength="16" autocomplete="nickname" placeholder="3-16 letters, numbers, _"></label>
         <label>Email <input type="email" id="aEmail" autocomplete="email"></label>
         <label>Password <input type="password" id="aPass" autocomplete="new-password" placeholder="6+ characters"></label>
         <div class="hint">Your guest stats on this device move into the new account.</div>
         <button type="button" class="primary" data-act="signup">${icon('sparkle')} Create account</button></div></div>`
      : `<div class="acard" data-form><div class="aav">${icon('user', 'big')}</div><div class="form"><label>Email <input type="email" id="aEmail" autocomplete="email"></label>
         <label>Password <input type="password" id="aPass" autocomplete="current-password"></label>
         <div class="row left"><button type="button" class="primary" data-act="signin">${icon('door')} Sign in</button><a class="small" data-act="reset">Forgot password?</a></div></div></div>`;
    return `${this._head('Account', 'save your stats and climb the all-time board', 'user')}${tabs}${form}
      <div class="or"><span>or</span></div><div class="row"><button type="button" class="google" data-act="google"><b class="g">G</b> Continue with Google</button></div>${status}${this._backRow()}`;
  }
}

// a player's page: face, level, headline numbers, everything else, and every achievement
export function profileHTML(p, self, levels) {
  const shots = p.shots || 0;
  let fav = null; for (const w of WEAPONS) if ((p[w[0]] || 0) > 0 && (!fav || p[w[0]] > p[fav[0]])) fav = w;
  const maxW = Math.max(1, ...WEAPONS.map(([k]) => p[k] || 0));
  const bosses = Object.entries(BOSS_BITS).filter(([, b]) => (p.bossMask & b) !== 0).map(([k]) => BOSS_NAMES[k]);
  const list = achievementsFor(levels), have = new Set((p.ach || []).filter((id) => list.some((a) => a.id === id)));
  const got = list.filter((a) => have.has(a.id)), locked = list.filter((a) => !have.has(a.id));
  const next = nextUp(p, levels);
  const sub = self && !account.signedIn && account.cloud ? 'guest on this device' : self ? 'that\'s you' : 'player';
  return `<div class="phead">
      <div class="pbig">${avatar(p.name, 116)}</div>
      <div class="pmain"><div class="pname2">${esc(p.name)} ${levelBadge(p.xp)}</div><div class="psub">${sub} · ${fmt(p.runs)} runs · ${hm(p.playtime)} played · <span id="prank"></span></div>${xpBar(p.xp, true)}
        <div class="pmini">${got.slice(-6).map((a) => `<span class="mini" title="${esc(a.name)}">${icon(a.icon)}</span>`).join('') || '<span class="hint">no badges yet</span>'}</div></div>
    </div>
    <div class="hero4">
      ${statCard('star', fmt(p.bestScore), 'best score', 'hero')}${statCard('wave', fmt(p.bestWave), 'furthest wave', 'hero')}${statCard('skull', fmt(p.kills), 'kills', 'hero')}${statCard('target', pct(p.hits, shots), 'accuracy', 'hero')}
    </div>
    <div class="psec"><h3>${icon('sword')} Combat</h3><div class="sgrid">
      ${statCard('head', fmt(p.headshots), 'headshots · ' + pct(p.headshots, p.kills))}${statCard('bolt', p.bestCombo ? 'x' + p.bestCombo : '—', 'best combo')}${statCard('medal', fmt(p.bestKillsRun), 'most kills in a run')}
      ${statCard('wing', fmt(p.airKills), 'airborne kills')}${statCard('ricochet', fmt(p.deflectKills), 'returned bullets')}${statCard('sword', fmt(p.executions), 'executions')}
      ${statCard('shield', fmt(p.perfectParries), 'perfect parries')}${statCard('scope', p.longestShot ? p.longestShot.toFixed(0) + ' m' : '—', 'longest shot')}${statCard('boss', fmt(p.bossKills), bosses.length ? 'bosses · ' + bosses.join(', ') : 'bosses')}
      ${levels.length > 1 ? levels.map((l) => statCard('map', fmt(p['bestScore_' + l.key] || 0), esc(l.name))).join('') : ''}${levels.some((l) => l.key === 'mexico') ? statCard('candy', fmt(p.pinatas), 'piñatas') : ''}
    </div></div>
    <div class="pcols2">
      <div class="psec"><h3>${icon('gun')} Weapons ${fav ? `<small>favorite: ${fav[1]}</small>` : ''}</h3><div class="wbars">${WEAPONS.map(([k, n, ic]) => `<div>${icon(ic)}<span>${n}</span><i><u style="width:${((p[k] || 0) / maxW * 100).toFixed(1)}%"></u></i><b>${fmt(p[k] || 0)}</b></div>`).join('')}</div></div>
      <div class="psec"><h3>${icon('users')} Online</h3><div class="sgrid small">
        ${statCard('trophy', fmt(p.ffaWins), 'wins · ' + pct(p.ffaWins, p.ffaMatches))}${statCard('users', fmt(p.ffaMatches), 'matches')}${statCard('target', kd(p).toFixed(2), 'K/D')}${statCard('flame', fmt(p.bestStreak), 'best streak')}
      </div></div>
    </div>
    ${next.length ? `<div class="psec"><h3>${icon('sparkle')} Next up</h3><div class="achs">${next.map((a) => achTile(a, p, false)).join('')}</div></div>` : ''}
    <div class="psec"><h3>${icon('medal')} Achievements <small>${got.length} / ${list.length}</small></h3>
      <div class="achbar"><i style="width:${(got.length / Math.max(1, list.length) * 100).toFixed(1)}%"></i></div>
      <div class="achs">${got.map((a) => achTile(a, p, true)).join('')}${locked.map((a) => achTile(a, p, false)).join('')}</div></div>
    <div class="row foot"><button type="button" class="alt" data-act="back">${icon('door')} Back</button>${self && account.cloud ? `<button type="button" data-act="account">${icon('user')} ${account.signedIn ? 'Account' : 'Sign in'}</button>` : ''}<button type="button" data-act="leaders">${icon('trophy')} Leaderboard</button></div>`;
}
