// Menu art: a small set of ballpoint-style icons and a doodle avatar drawn from each player's
// name, so every name on the leaderboard has a face. All inline SVG, nothing to download.

// ---------------- icons ----------------
// 32x32, drawn as pen strokes (stroke = currentColor) with a few solid ink fills
const P = (d, extra = '') => `<path d="${d}" ${extra}/>`;
const ICONS = {
  trophy: P('M10 5h12v6c0 5-3 8-6 8s-6-3-6-8z') + P('M10 7H5c0 4 2 6 5 6M22 7h5c0 4-2 6-5 6') + P('M16 19v5M11 27h10M12 24h8'),
  crown: P('M5 23l-1-13 7 6 5-9 5 9 7-6-1 13z') + P('M6 27h20'),
  star: P('M16 4l3.6 7.6 8.2 1-6 5.6 1.6 8.2L16 22.4l-7.4 4 1.6-8.2-6-5.6 8.2-1z'),
  skull: P('M7 15c0-6 4-10 9-10s9 4 9 10c0 3-1 5-3 6v4H10v-4c-2-1-3-3-3-6z') + P('M12 14.5a2 2 0 1 0 .1 0M20 14.5a2 2 0 1 0 .1 0', 'fill="currentColor"') + P('M14 25v3M18 25v3M15 19l1-2 1 2'),
  target: P('M16 4a12 12 0 1 0 .1 0M16 9a7 7 0 1 0 .1 0') + P('M16 14a2 2 0 1 0 .1 0', 'fill="currentColor"'),
  head: P('M16 4c6 0 9 4 9 9 0 4-2 7-5 8v4h-8v-4c-3-1-5-4-5-8 0-5 3-9 9-9z') + P('M3 13h7M22 13h7M16 1v6'),
  clock: P('M16 4a12 12 0 1 0 .1 0') + P('M16 9v7l5 3'),
  sword: P('M25 4l3 3-15 15-3-3z') + P('M8 17l7 7M10 22l-5 5M6 23l3 3'),
  bomb: P('M14 10a9 9 0 1 0 .1 0') + P('M19 9l3-3M22 6c1-2 3-2 4-1M25 2v2M29 5h-2M27 8l-1-1'),
  gun: P('M3 12h22l3 3H18v3l-3 1-1-4H9l-2 8H3l2-8') + P('M10 10V8h5'),
  scope: P('M16 5a11 11 0 1 0 .1 0') + P('M16 2v9M16 21v9M2 16h9M21 16h9'),
  bolt: P('M18 3L7 18h8l-2 11 12-16h-8z'),
  wave: P('M3 12c3-3 5-3 8 0s5 3 8 0 5-3 8 0M3 20c3-3 5-3 8 0s5 3 8 0 5-3 8 0'),
  flame: P('M16 29c-6 0-9-4-9-9 0-6 6-8 6-15 4 3 5 6 5 9 2-1 3-3 3-5 3 3 4 7 4 11 0 5-3 9-9 9z') + P('M16 29c-2 0-4-2-4-4s2-4 3-6c1 2 5 3 5 6 0 2-2 4-4 4z'),
  shield: P('M16 3l10 4v8c0 7-5 11-10 14C11 26 6 22 6 15V7z') + P('M11 16l4 4 7-8'),
  ricochet: P('M4 24L14 8l4 10 10-12') + P('M22 6h6v6'),
  undo: P('M8 11h12a7 7 0 010 14h-6') + P('M12 6l-5 5 5 5'),
  wing: P('M4 22c8 0 16-6 24-16-2 9-6 15-12 18M8 22c4 1 8 0 12-3M12 25c3 0 6-1 8-3'),
  boss: P('M6 26V12l4 4 6-9 6 9 4-4v14z') + P('M12 20a1.5 1.5 0 1 0 .1 0M20 20a1.5 1.5 0 1 0 .1 0', 'fill="currentColor"'),
  globe: P('M16 4a12 12 0 1 0 .1 0') + P('M4 16h24M16 4c-5 6-5 18 0 24M16 4c5 6 5 18 0 24'),
  candy: P('M10 16a6 6 0 1 0 12 0 6 6 0 1 0-12 0') + P('M10 16l-6-4v8zM22 16l6-4v8z'),
  medal: P('M11 3l5 9 5-9') + P('M16 14a7 7 0 1 0 .1 0') + P('M16 17l1 2h2l-1.5 1.5.5 2-2-1-2 1 .5-2L13 19h2z', 'fill="currentColor"'),
  user: P('M16 5a6 6 0 1 0 .1 0') + P('M5 28c0-6 5-10 11-10s11 4 11 10'),
  users: P('M12 7a5 5 0 1 0 .1 0M23 9a4 4 0 1 0 .1 0') + P('M3 27c0-5 4-9 9-9s9 4 9 9M20 19c5 0 9 3 9 8'),
  gear: P('M16 11a5 5 0 1 0 .1 0') + P('M16 3v4M16 25v4M3 16h4M25 16h4M7 7l3 3M22 22l3 3M7 25l3-3M22 10l3-3'),
  pad: P('M6 11h20c3 0 4 3 4 7s-1 8-4 8c-3 0-4-4-7-4h-6c-3 0-4 4-7 4s-4-4-4-8 1-7 4-7z') + P('M9 17h6M12 14v6') + P('M21 15a1 1 0 1 0 .1 0M24 18a1 1 0 1 0 .1 0', 'fill="currentColor"'),
  play: P('M9 5l18 11L9 27z', 'fill="currentColor"'),
  chart: P('M4 28h24M8 28V16M14 28V8M20 28V13M26 28V5'),
  lock: P('M8 15h16v12H8z') + P('M11 15v-4a5 5 0 0 1 10 0v4M16 20v3'),
  check: P('M5 17l7 7L27 7'),
  sparkle: P('M16 3c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10z') + P('M26 22c.5 3 1.5 4 4 4.5-2.5.5-3.5 1.5-4 4.5-.5-3-1.5-4-4-4.5 2.5-.5 3.5-1.5 4-4.5z'),
  heart: P('M16 27S4 19 4 11c0-4 3-6 6-6 3 0 5 2 6 4 1-2 3-4 6-4 3 0 6 2 6 6 0 8-12 16-12 16z'),
  map: P('M4 7l8-3 8 3 8-3v21l-8 3-8-3-8 3z') + P('M12 4v21M20 7v21'),
  door: P('M8 28V4h13v24M4 28h24') + P('M18 16a1 1 0 1 0 .1 0', 'fill="currentColor"'),
  pen: P('M22 4l6 6L11 27l-8 2 2-8z') + P('M19 7l6 6'),
};
export function icon(name, cls = '') { return `<svg class="ic ${cls}" viewBox="0 0 32 32" aria-hidden="true">${ICONS[name] || ICONS.star}</svg>`; }

// ---------------- doodle avatars ----------------
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const INKS = ['#1a30c0', '#d02030', '#2e3342', '#1f8f4e', '#d9820f', '#c6559a'];
const cache = new Map();
// a face drawn from the name: head shape, eyes, mouth, hat and ink all come from its hash
export function avatar(name, size = 48) {
  const key = String(name || '?').toLowerCase() + ':' + size; const hit = cache.get(key); if (hit) return hit;
  const r = rng(hashStr(String(name || '?').toLowerCase()));
  const ink = INKS[Math.floor(r() * INKS.length)], hatInk = INKS[Math.floor(r() * INKS.length)];
  // wobbly head outline
  const pts = []; const n = 9, rx = 17 + r() * 3, ry = 18 + r() * 3;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, w = 0.9 + r() * 0.18; pts.push([32 + Math.cos(a) * rx * w, 35 + Math.sin(a) * ry * w]); }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) { const p0 = pts[i], p1 = pts[(i + 1) % n], mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2; d += ` Q${p0[0].toFixed(1)} ${p0[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`; }
  d += ` Q${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)} ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  const ex = 6 + r() * 2.5, ey = 33 + r() * 2, eyeKind = Math.floor(r() * 4), mouthKind = Math.floor(r() * 5), hatKind = Math.floor(r() * 7);
  let face = '';
  if (eyeKind === 0) face += `<circle cx="${32 - ex}" cy="${ey}" r="2.2" fill="${ink}"/><circle cx="${32 + ex}" cy="${ey}" r="2.2" fill="${ink}"/>`;
  else if (eyeKind === 1) face += `<path d="M${29 - ex} ${ey - 3}l5 2M${35 + ex} ${ey - 3}l-5 2" stroke="${ink}"/><circle cx="${32 - ex + 0.5}" cy="${ey + 1}" r="1.8" fill="${ink}"/><circle cx="${32 + ex - 0.5}" cy="${ey + 1}" r="1.8" fill="${ink}"/>`;
  else if (eyeKind === 2) face += `<path d="M${30 - ex} ${ey}q2-3 4 0M${30 + ex} ${ey}q2-3 4 0" stroke="${ink}"/>`;
  else face += `<circle cx="${32 - ex}" cy="${ey}" r="3.4" stroke="${ink}"/><circle cx="${32 + ex}" cy="${ey}" r="3.4" stroke="${ink}"/><circle cx="${32 - ex + 1}" cy="${ey + 0.5}" r="1.3" fill="${ink}"/><circle cx="${32 + ex + 1}" cy="${ey + 0.5}" r="1.3" fill="${ink}"/>`;
  const my = 44 + r() * 2;
  face += [
    `<path d="M26 ${my}q6 5 12 0" stroke="${ink}"/>`,
    `<path d="M27 ${my + 1}h10" stroke="${ink}"/>`,
    `<ellipse cx="32" cy="${my + 1}" rx="2.6" ry="3" stroke="${ink}"/>`,
    `<path d="M25 ${my - 1}q7 7 14 0z" fill="${ink}"/><path d="M28 ${my}v2M32 ${my + 0.5}v2.5M36 ${my}v2" stroke="#faf8ee" stroke-width="1.3"/>`,
    `<path d="M26 ${my + 2}q6-5 12 0" stroke="${ink}"/>`,
  ][mouthKind];
  if (r() < 0.45) face += `<path d="M${21 - r() * 2} ${ey + 6}l3 2M${20 - r() * 2} ${ey + 8}l3 2M${43 + r() * 2} ${ey + 6}l-3 2M${44 + r() * 2} ${ey + 8}l-3 2" stroke="${ink}" stroke-width="1.2" opacity=".6"/>`;
  const hat = [
    `<path d="M15 22q17-16 34 0z" fill="${hatInk}"/><path d="M33 21q12-1 16 3" stroke="${hatInk}" stroke-width="3"/>`,
    `<path d="M16 22q16-18 32 0" fill="${hatInk}"/><circle cx="32" cy="7" r="3.6" fill="${hatInk}"/><path d="M16 22h32" stroke="${hatInk}" stroke-width="3"/>`,
    `<path d="M19 20l2-11 6 6 5-9 5 9 6-6 2 11z" fill="${hatInk}"/>`,
    `<path d="M14 24q18-5 36 0" stroke="${hatInk}" stroke-width="4"/><path d="M48 24l7-4M48 25l7 3" stroke="${hatInk}" stroke-width="2.4"/>`,
    '',
    `<path d="M18 21l3-9 4 7 4-10 4 10 4-8 3 10" stroke="${ink}" stroke-width="2.4"/>`,
    `<path d="M12 40q-2-26 20-28 22 2 20 28" stroke="${hatInk}" stroke-width="3"/>`,
  ][hatKind];
  const svg = `<svg class="av" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2"><path d="${d}" fill="#faf8ee" stroke="${ink}" stroke-width="2.6"/>${face}${hat}</g></svg>`;
  if (cache.size > 400) cache.clear(); cache.set(key, svg); return svg;
}

// a hand-drawn underline / scribble for titles
export const scribble = (w = 320) => `<svg class="scrib" viewBox="0 0 ${w} 18" preserveAspectRatio="none" aria-hidden="true"><path d="M4 12C${w * 0.2} 4 ${w * 0.4} 15 ${w * 0.6} 8S${w * 0.9} 6 ${w - 4} 10" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><path d="M${w * 0.1} 15C${w * 0.35} 10 ${w * 0.6} 16 ${w * 0.92} 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/></svg>`;
