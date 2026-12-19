// Accounts and the all-time leaderboard, on Firebase (Auth + Firestore Lite).
// The SDK is only fetched after the game is up, and only if src/firebase-config.js is filled in.
// Without it everything still works in "local" mode: lifetime stats, achievements and your own
// best runs are kept in localStorage, and the leaderboard shows your personal records.
//
// Firestore layout (see firestore.rules):
//   players/{uid}   public profile + lifetime stats, readable by anyone, written only by its owner
//   names/{lower}   { uid } - reserves a display name so no two players share one
import { firebaseConfig } from './firebase-config.js';
import { STAT_FIELDS, SCHEMA, emptyLifetime, normalizeLifetime, mergeLifetimes, kdRank } from './stats.js';

const GUEST_KEY = 'doodle_guest_v1', RUNS_KEY = 'doodle_runs_v1:', CACHE_KEY = 'doodle_profile_v1', PENDING_KEY = 'doodle_pending_v1:';
export const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
export const CATEGORIES = [
  { key: 'score', label: 'High score', short: 'Score', field: (map) => (map ? 'bestScore_' + map : 'bestScore') },
  { key: 'wave', label: 'Best wave', short: 'Wave', field: () => 'bestWave' },
  { key: 'kills', label: 'Total kills', short: 'Kills', field: () => 'kills' },
  { key: 'wins', label: 'Online wins', short: 'Wins', field: () => 'ffaWins' },
  { key: 'kd', label: 'K/D', short: 'K/D', field: () => 'kdRank', note: 'online, 3+ finished matches' },
  { key: 'level', label: 'Level', short: 'XP', field: () => 'xp' },
];
const SAVE_GAP = 4500;  // the rules turn away writes closer together than 4 s; stay a little above that

const readJSON = (k) => { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } };
const writeJSON = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function friendlyAuthError(e) {
  const c = String((e && (e.code || e.message)) || e || '');
  if (/name-taken/.test(c)) return 'That name is taken. Try another.';
  if (/bad-name/.test(c)) return 'Names are 3-16 letters, numbers or _';
  if (/email-already-in-use/.test(c)) return 'That email already has an account. Sign in instead.';
  if (/invalid-email/.test(c)) return 'That email address does not look right.';
  if (/weak-password/.test(c)) return 'Use a password of at least 6 characters.';
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'Wrong email or password.';
  if (/missing-password/.test(c)) return 'Enter your password.';
  if (/too-many-requests/.test(c)) return 'Too many tries. Wait a minute and try again.';
  if (/popup-closed|cancelled-popup/.test(c)) return 'Sign-in window closed before finishing.';
  if (/popup-blocked/.test(c)) return 'Your browser blocked the sign-in window. Allow pop-ups for this site.';
  if (/network|unavailable|offline|Failed to fetch/i.test(c)) return 'Could not reach the server. Check your connection.';
  if (/operation-not-allowed/.test(c)) return 'This sign-in method is not turned on in the Firebase project.';
  if (/unauthorized-domain/.test(c)) return 'This site is not on the Firebase project\'s list of authorized domains.';
  if (/requires-recent-login/.test(c)) return 'For safety, sign out and back in, then try again.';
  if (/permission-denied/.test(c)) return 'The server refused that change. Try again in a few seconds.';
  return 'Something went wrong (' + c.replace(/^.*?\//, '').slice(0, 60) + ')';
}

class Account {
  constructor() {
    const cfg = (typeof window !== 'undefined' && window.DOODLE_FIREBASE_CONFIG) || firebaseConfig;
    this.config = cfg && cfg.apiKey && cfg.projectId ? cfg : null;
    this.cloud = !!this.config;
    // local: no Firebase config | loading | guest: signed out | needsName: signed in, no profile yet | signed | offline
    this.state = this.cloud ? 'loading' : 'local';
    this.user = null; this.uid = null; this.profile = null; this.error = '';
    this.guest = normalizeLifetime(readJSON(GUEST_KEY));
    this.fb = null; this.db = null; this.auth = null; this._subs = new Set(); this._cache = new Map();
    this._lastSave = 0; this._saving = null; this._want = null; this._created = null;
    const cached = readJSON(CACHE_KEY);
    if (this.cloud && cached && cached.uid && cached.profile) { this.uid = cached.uid; this.profile = this._clean(cached.profile); }
  }
  get stats() { return this.profile && (this.state === 'signed' || this.state === 'loading' || this.state === 'offline') ? this.profile : this.guest; }
  get name() { return this.profile ? this.profile.name : null; }
  get signedIn() { return this.state === 'signed'; }
  get email() { return this.user ? this.user.email : null; }
  get online() { return !!(this.cloud && this.fb && this.db); }
  on(fn) { this._subs.add(fn); return () => this._subs.delete(fn); }
  _emit() { for (const f of this._subs) { try { f(this); } catch (e) { console.error(e); } } }
  _clean(p) { return { name: String(p.name || ''), nameLower: String(p.nameLower || '').toLowerCase(), ...normalizeLifetime(p) }; }

  async init() {
    if (!this.cloud) { this._emit(); return; }
    try {
      // the one-file build ships Firebase inside the page; the folder build fetches vendor/firebase/firebase.js
      const fb = (typeof window !== 'undefined' && window.DOODLE_FIREBASE_LIB) || await import((typeof window !== 'undefined' && window.DOODLE_FIREBASE_MODULE) || new URL('vendor/firebase/firebase.js', document.baseURI).href);
      this.fb = fb;
      const app = fb.initializeApp(this.config);
      this.auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence], popupRedirectResolver: fb.browserPopupRedirectResolver });
      this.db = fb.getFirestore(app);
      // local testing against `firebase emulators:start`: open the game with ?emulators
      if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]emulators\b/.test(location.search)) {
        fb.connectAuthEmulator(this.auth, 'http://127.0.0.1:9099', { disableWarnings: true }); fb.connectFirestoreEmulator(this.db, '127.0.0.1', 8080);
      }
      await new Promise((resolve) => {
        let first = true;
        fb.onAuthStateChanged(this.auth, (user) => { this._onUser(user).finally(() => { if (first) { first = false; resolve(); } }); });
      });
    } catch (e) {
      console.warn('[account] Firebase unavailable:', e); this.state = 'offline'; this.error = 'The account service could not be reached.'; this._emit();
    }
  }
  async _onUser(user) {
    const fb = this.fb; this.user = user;
    if (!user) { this.uid = null; this.profile = null; this._created = null; writeJSON(CACHE_KEY, null); this.state = 'guest'; this._emit(); return; }
    if (this.uid !== user.uid) this.profile = null;
    this.uid = user.uid; this.state = 'loading'; this._emit();
    try {
      const snap = await fb.getDoc(fb.doc(this.db, 'players', user.uid));
      if (snap.exists()) {
        const d = snap.data(); this._created = d.created || null; this.profile = this._clean(d); this.state = 'signed';
        // a run saved while offline: fold it in (every field only ever grows, so max is safe)
        const pend = readJSON(PENDING_KEY + user.uid);
        if (pend) { const merged = this._maxMerge(this.profile, this._clean(pend)); writeJSON(PENDING_KEY + user.uid, null); if (JSON.stringify(merged) !== JSON.stringify(this.profile)) { this.profile = merged; this._queueSave(); } }
        writeJSON(CACHE_KEY, { uid: user.uid, profile: this.profile });
      } else { this.profile = null; this.state = 'needsName'; }
    } catch (e) {
      console.warn('[account] profile load failed', e); this.error = friendlyAuthError(e);
      this.state = this.profile ? 'offline' : 'needsName';
    }
    this._emit();
  }
  _maxMerge(a, b) {
    const out = { name: a.name, nameLower: a.nameLower };
    for (const k of STAT_FIELDS) {
      const s = SCHEMA[k];
      if (s.kind === 'list') out[k] = [...new Set([...(a[k] || []), ...(b[k] || [])])].slice(0, s.max);
      else if (s.kind === 'mask') out[k] = (a[k] | b[k]);
      else out[k] = Math.max(a[k] || 0, b[k] || 0);
    }
    out.kdRank = kdRank(out); return out;
  }

  // ---------- sign in / out ----------
  async signUp(email, password, name) {
    if (!NAME_RE.test(name || '')) throw { code: 'bad-name' };
    if (await this.nameTaken(name)) throw { code: 'name-taken' };
    const cred = await this.fb.createUserWithEmailAndPassword(this.auth, String(email).trim(), password);
    await this._waitFor(cred.user.uid);
    await this.claimName(name);
  }
  async signIn(email, password) { const cred = await this.fb.signInWithEmailAndPassword(this.auth, String(email).trim(), password); await this._waitFor(cred.user.uid); }
  async google() { const cred = await this.fb.signInWithPopup(this.auth, new this.fb.GoogleAuthProvider()); await this._waitFor(cred.user.uid); }
  async resetPassword(email) { await this.fb.sendPasswordResetEmail(this.auth, String(email).trim()); }
  async signOut() { await this.fb.signOut(this.auth); this.user = null; this.uid = null; this.profile = null; this._created = null; writeJSON(CACHE_KEY, null); this.state = 'guest'; this._cache.clear(); this._emit(); }
  async _waitFor(uid) { for (let i = 0; i < 100 && !(this.uid === uid && this.state !== 'loading'); i++) await sleep(50); }
  async nameTaken(name) {
    const snap = await this.fb.getDoc(this.fb.doc(this.db, 'names', String(name).toLowerCase()));
    return snap.exists() && snap.data().uid !== this.uid;
  }
  // first name for a new account (guest stats on this device move into it), or a rename
  async claimName(name) {
    const fb = this.fb, db = this.db, uid = this.uid; if (!uid) throw { code: 'not-signed-in' };
    name = String(name || '').trim(); if (!NAME_RE.test(name)) throw { code: 'bad-name' };
    const lower = name.toLowerCase();
    const wait = this._lastSave + SAVE_GAP - Date.now(); if (wait > 0) await sleep(wait);
    let fresh = false, stats = null;
    await fb.runTransaction(db, async (tx) => {
      const nref = fb.doc(db, 'names', lower), pref = fb.doc(db, 'players', uid);
      const n = await tx.get(nref); const p = await tx.get(pref);
      if (n.exists() && n.data().uid !== uid) throw { code: 'name-taken' };
      if (!p.exists()) {
        fresh = true; stats = mergeLifetimes(emptyLifetime(), this.guest);
        tx.set(pref, { name, nameLower: lower, created: fb.serverTimestamp(), updated: fb.serverTimestamp(), ...this._wire(stats) });
        tx.set(nref, { uid });
      } else {
        const old = p.data(); stats = this._clean(old);
        tx.set(pref, { name, nameLower: lower, created: old.created, updated: fb.serverTimestamp(), ...this._wire(stats) });
        if (old.nameLower !== lower) { tx.delete(fb.doc(db, 'names', old.nameLower)); tx.set(nref, { uid }); }
      }
    });
    this._lastSave = Date.now();
    if (fresh) { this.guest = emptyLifetime(); writeJSON(GUEST_KEY, this.guest); const gr = readJSON(RUNS_KEY + 'guest'); if (gr) { writeJSON(RUNS_KEY + uid, gr); writeJSON(RUNS_KEY + 'guest', null); } }
    const snap = await fb.getDoc(fb.doc(db, 'players', uid)); const d = snap.data(); this._created = d.created;
    this.profile = this._clean(d); this.state = 'signed'; writeJSON(CACHE_KEY, { uid, profile: this.profile }); this._cache.clear(); this._emit();
  }
  async deleteAccount() {
    const fb = this.fb, db = this.db, uid = this.uid; if (!uid || !this.profile) return;
    const b = fb.writeBatch(db); b.delete(fb.doc(db, 'players', uid)); b.delete(fb.doc(db, 'names', this.profile.nameLower)); await b.commit();
    writeJSON(CACHE_KEY, null); writeJSON(RUNS_KEY + uid, null); writeJSON(PENDING_KEY + uid, null); this.profile = null; this.state = 'needsName';
    await fb.deleteUser(this.user);
    this.user = null; this.uid = null; this.state = 'guest'; this._cache.clear(); this._emit();
  }

  // ---------- saving ----------
  // only the schema fields go over the wire, as whole numbers where the rules want ints
  _wire(L) {
    const o = {};
    for (const k of STAT_FIELDS) { const s = SCHEMA[k]; o[k] = s.kind === 'list' ? (L[k] || []).slice(0, s.max) : s.float || s.kind === 'number' ? Number(L[k] || 0) : Math.round(L[k] || 0); }
    o.kdRank = kdRank(o); return o;
  }
  // replace lifetime stats with `L` (already merged with the finished run) and persist it
  commit(L) {
    L = normalizeLifetime(L);
    if (this.profile && this.uid) {
      this.profile = { name: this.profile.name, nameLower: this.profile.nameLower, ...L };
      // kept on the device until the server has it, so a closed tab or a dropped connection loses nothing
      writeJSON(CACHE_KEY, { uid: this.uid, profile: this.profile }); writeJSON(PENDING_KEY + this.uid, this.profile);
      this._cache.clear(); this._emit();
      return this._queueSave();
    }
    this.guest = L; writeJSON(GUEST_KEY, L); this._emit(); return Promise.resolve(true);
  }
  _queueSave() {
    this._want = true;
    if (!this._saving) this._saving = this._saveLoop().finally(() => { this._saving = null; });
    return this._saving;
  }
  async _saveLoop() {
    let ok = true;
    while (this._want) {
      this._want = false; const wait = this._lastSave + SAVE_GAP - Date.now(); if (wait > 0) await sleep(wait);
      const fb = this.fb, uid = this.uid, p = this.profile; if (!fb || !uid || !p || !this._created) { writeJSON(PENDING_KEY + uid, p); return false; }
      try {
        await fb.setDoc(fb.doc(this.db, 'players', uid), { name: p.name, nameLower: p.nameLower, created: this._created, updated: fb.serverTimestamp(), ...this._wire(p) });
        this._lastSave = Date.now(); if (!this._want) writeJSON(PENDING_KEY + uid, null); if (this.state === 'offline') { this.state = 'signed'; this._emit(); }
      } catch (e) {
        console.warn('[account] save failed', e); ok = false; writeJSON(PENDING_KEY + uid, p);
        if (/permission-denied/.test(String(e && e.code)) && !this._retried) { this._retried = true; this._want = true; this._lastSave = Date.now(); continue; }
        this.error = friendlyAuthError(e); break;
      }
    }
    this._retried = false; return ok;
  }

  // ---------- local run history (this device) ----------
  _runsKey() { return RUNS_KEY + (this.profile && this.uid ? this.uid : 'guest'); }
  localRuns(map) { const all = readJSON(this._runsKey()) || {}; return Array.isArray(all[map]) ? all[map] : []; }
  addLocalRun(map, run) {
    const key = this._runsKey(); const all = readJSON(key) || {}; const list = Array.isArray(all[map]) ? all[map] : [];
    const row = { s: Math.round(run.score), w: run.wave, k: run.kills, d: Date.now() }; list.push(row); list.sort((a, b) => b.s - a.s);
    all[map] = list.slice(0, 25); writeJSON(key, all);
    const place = all[map].indexOf(row); return { place: place >= 0 ? place + 1 : list.length, of: list.length };
  }

  // ---------- reading the board ----------
  async _cached(key, ms, fn) {
    const c = this._cache.get(key); if (c && Date.now() - c.t < ms) return c.v;
    const v = await fn(); this._cache.set(key, { t: Date.now(), v }); return v;
  }
  _col() { return this.fb.collection(this.db, 'players'); }
  async top(field, n = 50) {
    return this._cached('top:' + field + ':' + n, 30000, async () => {
      const fb = this.fb; const snap = await fb.getDocs(fb.query(this._col(), fb.where(field, '>', 0), fb.orderBy(field, 'desc'), fb.limit(n)));
      return snap.docs.map((d) => { const x = d.data(); return { uid: d.id, name: String(x.name || '?'), value: Number(x[field] || 0), xp: Number(x.xp || 0), wave: Number(x.bestWave || 0), kills: Number(x.kills || 0), wins: Number(x.ffaWins || 0), matches: Number(x.ffaMatches || 0), score: Number(x.bestScore || 0), ach: Array.isArray(x.ach) ? x.ach.length : 0 }; });
    });
  }
  async total(field) { return this._cached('total:' + field, 60000, async () => { const fb = this.fb; const r = await fb.getCount(fb.query(this._col(), fb.where(field, '>', 0))); return r.data().count; }); }
  // 1 + how many players have a higher value: ties share a place
  async rankOf(field, value) {
    if (!(value > 0)) return null;
    return this._cached('rank:' + field + ':' + value, 20000, async () => { const fb = this.fb; const r = await fb.getCount(fb.query(this._col(), fb.where(field, '>', value))); return r.data().count + 1; });
  }
  async profileOf(uid) { const fb = this.fb; const s = await fb.getDoc(fb.doc(this.db, 'players', uid)); return s.exists() ? this._clean(s.data()) : null; }
  // the scores a run on `map` is up against, for the live rank in the corner
  async liveBoard(map) {
    if (this.online && this.state !== 'offline') {
      try {
        const field = 'bestScore_' + map; const rows = (await this.top(field, 100)).filter((r) => r.uid !== this.uid);
        const total = await this.total(field);
        return { source: 'cloud', field, values: rows.map((r) => r.value), names: rows.map((r) => r.name), total };
      } catch (e) { console.warn('[account] live board failed', e); }
    }
    const runs = this.localRuns(map);
    return { source: 'local', field: null, values: runs.map((r) => r.s), names: runs.map(() => 'your run'), total: runs.length };
  }
}

export const account = new Account();
