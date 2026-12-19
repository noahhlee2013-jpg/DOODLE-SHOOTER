// Builds index.html: the whole game (code, styles, three.js, PeerJS, Firebase) in one file, so the page
// works wherever it is uploaded. dev.html is the same game loaded straight from src/ while you work on it.
// Needs: npm i esbuild   Run: node tools/build-single.mjs
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const three = { name: 'three', setup(b) {
  b.onResolve({ filter: /^three$/ }, () => ({ path: root + 'vendor/three/three.module.js' }));
  b.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: root + 'vendor/three/' + a.path.slice(6) }));
} };
writeFileSync(root + 'tools/.single-entry.js', `import * as fb from '${root}vendor/firebase/firebase.js';\nwindow.DOODLE_FIREBASE_LIB = fb;\nawait import('${root}src/main.js');\n`);
const r = await esbuild.build({ entryPoints: [root + 'tools/.single-entry.js'], bundle: true, format: 'esm', minify: true, target: 'es2022', write: false, plugins: [three], legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// fonts go inline too, so the page needs nothing else
const css = readFileSync(root + 'style.css', 'utf8').replace(/url\('(vendor\/fonts\/[^']+\.woff2)'\)/g, (m, f) => `url('data:font/woff2;base64,${readFileSync(root + f).toString('base64')}')`);
const peer = readFileSync(root + 'vendor/peerjs/peerjs.min.js', 'utf8').replace(/<\/script/gi, '<\\/script');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Doodle District</title>
<link rel="icon" href="data:,">
<script>
// ===== Accounts + global leaderboard =====
// Paste your Firebase web app config between the braces to turn them on (see README: "Setting up accounts").
// Leave it as null to play without accounts (stats are then kept on each player's device).
window.DOODLE_FIREBASE_CONFIG = null;
// window.DOODLE_FIREBASE_CONFIG = { apiKey: 'AIza...', authDomain: 'your-project.firebaseapp.com', projectId: 'your-project', appId: '1:123:web:abc' };
</script>
<style>${css}</style>
</head>
<body>
<canvas id="c"></canvas>
<div id="hud"></div>
<script>
// if the game cannot start (no WebGL, an old browser, a script error), say why instead of showing a blank page
window.addEventListener('error', function (e) { window.__bootError = window.__bootError || e.message; });
setTimeout(function () {
  if (window.__game) return;
  var d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#f6f3e6;color:#1a30c0;font:20px/1.5 sans-serif;text-align:center;padding:30px';
  d.innerHTML = '<div><b style="font-size:28px">Doodle District could not start</b><br>' + (window.__bootError ? 'Error: ' + String(window.__bootError).replace(/</g, '&lt;') + '<br>' : '') + 'Try an up-to-date Chrome, Edge or Firefox with hardware acceleration turned on.</div>';
  document.body.appendChild(d);
}, 8000);
</script>
<script>${peer}</script>
<script type="module">${js}</script>
</body>
</html>`;
writeFileSync(root + 'index.html', html);
console.log('index.html bytes', html.length);
