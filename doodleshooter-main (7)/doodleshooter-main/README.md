# Doodle District

A first-person survival shooter drawn in blue ballpoint on lined notebook paper. Grapple across
rooftops and canyons, slice bullets back at the doodles that fired them, lob grenades, and see how
many waves you can survive. Play alone, survive with friends, or fight them.

Everything you see is generated in code with three.js. There are no models, textures or sound
files: the paper, the ink outlines, the hatching, the enemies and the music are all procedural, including the 8-bit themes, one per map (toggle them in settings or with M).

## Running it

`index.html` is the whole game in one file (code, styles, three.js, PeerJS, Firebase and fonts all
inside it). Open it from any web server, or just upload it anywhere.

`dev.html` is the same game loaded straight from `src/`, for working on the code. Locally:

```bash
python3 serve.py 8910
```

then open http://127.0.0.1:8910/dev.html. After changing anything in `src/` or `style.css`, rebuild
`index.html` with `npm i esbuild && node tools/build-single.mjs`.

### Deploying (Vercel or any static host)

Deploy `index.html`. It needs no other file, so it works whether you upload the whole project, just
that one file, or the project inside a subfolder. On Vercel: framework preset "Other", no build
command, and make sure `index.html` is at the top of what you deploy (or set the project's Root
Directory to the folder that holds it). To turn on accounts there, paste your Firebase config into
the `window.DOODLE_FIREBASE_CONFIG` line near the top of `index.html`.

Accounts and the online leaderboard need a free Firebase project (below); without one the game
still runs and keeps your stats, achievements and best runs on your device.

## Accounts, leaderboard and achievements

- **Accounts**: email + password or Google sign-in, a unique display name (3-16 letters, numbers or _),
  rename, sign out, password reset and account deletion. Stats you earned as a guest move into the
  first account you create on that device. Your account name is used in online lobbies.
- **All-time leaderboard** with six boards: high score (per map once more maps are on), furthest
  wave, total kills, online wins, K/D (3+ finished matches) and level. Click any name to open that
  player's profile. Ties share a place.
- **It tells you where you stand**: a live rank under your score while you play ("#57 all-time ·
  320 to pass Inky"), and after every run the death screen shows where that run lands, your best
  rank, wave and kill ranks, accuracy, headshots, best combo, XP earned and any level-up. Online
  matches end with wins, kills, deaths, XP and your wins rank.
- **Profiles**: level and XP bar, best scores, runs, kills, headshot rate, accuracy, favorite
  weapon, kills by weapon, airborne kills, returned bullets, executions, perfect parries, longest
  shot, bosses defeated, online matches, win rate, K/D, best streak and time played.
- **28 achievements** (26 while Doodle Mexico is switched off), with a pop-up the moment you earn one.
- **Levels**: solo XP is your score; online it is 100 per kill, plus a bonus for finishing and winning.

### Setting up accounts (Firebase, free tier is plenty)

1. Create a project at https://console.firebase.google.com and add a **Web app**. Paste its config
   into the `window.DOODLE_FIREBASE_CONFIG = null;` line near the top of `index.html` (replace `null`
   with the object; these values are not secret). For `dev.html`, put it in `src/firebase-config.js`.
2. **Authentication → Sign-in method**: enable **Email/Password** and **Google**.
   **Authentication → Settings → Authorized domains**: add the domain you host on (e.g. your Vercel URL).
3. **Firestore Database**: create it (production mode), then publish the rules in `firestore.rules`,
   either by pasting them into **Firestore → Rules** or with the Firebase CLI:
   `npm i -g firebase-tools && firebase login && firebase use <project-id> && firebase deploy --only firestore:rules`.
   No extra indexes are needed.

The rules only let players write their own profile, only let stats go up (by a capped amount per
save, at most one save every 4 s), validate every field and achievement id, and keep names unique.
Like any leaderboard written straight from the browser it can't stop a determined cheater; for
that you would move score submission into a Cloud Function.

`firestore.rules` is generated from the stat schema in `src/stats.js` by `node tools/gen-rules.mjs`;
run it again if you add a stat. `vendor/firebase/firebase.js` is a bundle of just the Firebase pieces
the game uses (Auth + Firestore Lite, about 67 KB gzipped); it loads after the game is already
running, so it never delays the first frame. `tools/firebase-entry.js` shows how to rebuild it.
To test against local emulators run `firebase emulators:start` and open the game with `?emulators`.

## Menus and the katana

The menus are drawn like the rest of the game: notebook-paper cards with tape, two hand-lettered
fonts (Patrick Hand and Permanent Marker, bundled in `vendor/fonts` with their licenses), ink icons,
and a doodle face for every player generated from their name. The main menu has your player card
(level, XP, bests, rank, latest badges) and a live top 5. The leaderboard has a podium; profiles
show stat cards, kills by weapon and every achievement with a progress bar.

The katana swings like a real one: the hands carry the blade round an arc from the chest, edge
first, through the target and on into a follow-through. The combo is kesa-giri (down across from the
right shoulder), gyaku-kesa (rising back the other way) and a straight overhead cut, each with a
crescent trail. The hit lands as the blade crosses the middle of the arc, about 40 ms after you
press. Raising the guard snaps the blade across your body. A block whips the blade out across the
round and back. A perfect parry adds a freeze frame, slow motion, an inverted impact frame, speed
lines, shockwave rings, a glint, an orange blade and a KLANG!, and opens a short window where your
next slash is a flat COUNTER cut that lunges and hits twice as hard.
**Settings → Comfort → Reduce screen flashes** turns the impact frame off.

**Settings** is a notebook with index tabs: Gameplay (FOV, mouse and aim sensitivity, invert, sprint
toggle, hit freeze), Controller (stick speed, deadzone, invert, vibration), Video (graphics preset,
V-Sync, frame cap, FPS counter, camera kicks, bob and shake), Audio (master, music, effects), HUD
(size, crosshair style, colour and size, damage numbers, kill feed, live rank, tips), Notebook (pen
colour, ruled/graph/dot/legal/blank paper, margin line, grain) and Comfort. **Controls** is one sheet
with every action: click a key to change it, × removes it, + adds a second or third key (mouse
buttons and the wheel work too). Each weapon can have its own keys, and hovering an action lights it
up on a keyboard drawing.

## Weapons, kills and gore

The view models are built to real proportions: an M4-style carbine (rail, M-LOK handguard, curved
magazine, vertical grip, holographic sight with a ring-and-dot reticle), a pump shotgun (vent rib and
bead, grooved wooden pump on action bars, side-saddle shells, wooden stock), a bolt-action sniper
(fluted barrel, muzzle brake, skeleton stock, a scope with turrets and bells, folded bipod; the bolt
lifts and pulls back after every shot) and a katana (curved blade with a hamon and shinogi line,
brass habaki, oval tsuba, diamond-wrapped handle). Gloved hands hold each one.

Every weapon puts doodles down differently:
- **Rifle**: rounds punch holes you can see straight through; they stagger back, buckle at the
  knees and fold over.
- **Shotgun**: up close they are thrown off their feet, sometimes losing a limb, and slam into
  whatever is behind them.
- **Sniper**: a headshot takes the head clean off and the body stands there a beat before it drops;
  a body shot spins them round. The round goes on through up to three bodies (COLLATERAL!), and
  heavy rounds leave an exit wound out the back.
- **Katana**: cuts them in two along the exact path of the blade (diagonal, rising or straight
  down). The upper half slides off, the cut faces are solid red ink, and the legs stand for a moment
  before they go.

When you die, time slows and the camera leaves your body. It pulls back over your doodle as it goes
down, swings round to circle whoever got you, stamps the page, and an ink wipe takes you to the
results. Click or press a key to skip. Online, the short version plays while you wait to respawn.

## Graphics and frame rate

Settings → Video has the **Graphics** preset, **V-Sync**, a **frame cap** and a **Show FPS** counter.

- **Auto** (default) measures your monitor's refresh rate (60, 120, 144, 240 Hz...) and moves the
  render resolution between 50% and 100% to hold it. It only lowers resolution when the GPU is
  what's holding a frame back, steps back up when there's headroom, and backs off if a step up costs
  frames.
- **High** pins full resolution (up to 2x on high-DPI screens). **Balanced** and **Performance** pin
  lower resolutions and draw fewer cosmetic particles.
- **V-Sync off** runs the game loop uncapped, as fast as your PC allows, for the lowest input lag
  (Auto then still aims at your monitor's refresh rate). Browsers always show finished frames at the
  monitor's refresh. For true tearing-style V-Sync off, start Chrome with
  `--disable-gpu-vsync --disable-frame-rate-limit`.

Under the hood: ray casts walk the level's spatial grid instead of testing every box (23x faster; this
was taking ~35 ms a frame in big fights because of blood droplets), particles are recycled instead of
allocated, enemy and player figures share geometry and merge their rigid parts (about a third fewer
draw calls, and no more GPU memory growing with every kill), the full-screen ink pass reads its paper
grain and wobble from a texture baked once per resize, and the HUD only touches the page when a
value actually changes.

## Modes

- **Solo**: survive the waves. Bosses every fifth wave, checkpoints unlock at wave 5, 10, 15...
- **Free for all**: up to ten players, first to 20 kills, with a ten minute cap shown on screen that starts once a second player is in. Anyone in the lobby can start. After the death cam a press of any button brings you back with a two second shield; two and a half minutes without input gets you kicked, with a one-click rejoin. Health
  regenerates after a few seconds out of combat (not while sprinting), so only ammo drops in.

Multiplayer is peer-to-peer over WebRTC (PeerJS), so it works from a static host with no game
server. Under PLAY ONLINE you can Quick Play (joins an open public lobby, or opens one for you),
create a public or private lobby, or join a friend's lobby with their five letter code. People can
join a match already in progress. The host's browser keeps score; each player runs their own body.

### Multiplayer notes

Matchmaking uses the free public PeerJS server to introduce players, then the game traffic goes
straight between browsers (positions 30 times a second, other players drawn about 50 ms behind).
Most home connections connect directly. Some strict networks (certain school, office and mobile
networks) can't, because there is no relay (TURN) server. To add one, set
`window.DOODLE_ICE_SERVERS = [{ urls: 'turn:…', username: '…', credential: '…' }]` before the game loads. To
use your own matchmaking server instead of the public one (`npx peerjs --port 9000`), set
`window.DOODLE_PEER_SERVER = { host, port, path, secure }`.

## Controls

| Action | Mouse + keyboard | PS5 controller |
| --- | --- | --- |
| Move / look / sprint | WASD, mouse, Shift | L stick, R stick, L3 |
| Fire / slash | LMB | R2 |
| Aim / block (katana) | RMB | L2 |
| Jump, wall jump, double jump | Space | ✕ |
| Slide, air dash | C / Ctrl (X, Alt) | ○ |
| Grapple (hold to reel) | Q / E | L1 |
| Quick katana slash | F | R1 |
| Reload | R | □ |
| Grenade (hold to throw further) | G | R3 or d-pad up |
| Katana dash (gauge lit) | both mouse buttons or X | L2 + R2 |
| Weapons | 1-4 / wheel (each can get its own keys) | △, d-pad |
| Scoreboard (online) | Tab | Create |
| Menu / back | Esc | Options |

Every keyboard and mouse binding can be changed under **Controls**. On-screen hints follow your bindings and whichever device you touched last.

## Weapons and gear

Rifle, shotgun, sniper (with scope) and a katana. Holding block with the katana parries
some incoming bullets and returns a share of them. Katana kills charge a gauge; when it is lit you
can dash to a marked enemy and execute it (solo only). Grenades bounce, then go off in a thick orange blast that scorches the paper; holding the
button winds up a longer throw and shows the arc. The grapple runs on breath: hanging drains it,
landing refills it, and a slash through someone's rope cuts it. Against other players a raised katana parries
slashes and turns some bullets aside, and the guns use their own damage table; the sniper still erases in one shot.

## Maps

- **Doodle District**: streets, rooftops and fire escapes, with grapple rings on the high spots. Solo
  plays the tight original block. A match opens it up: a ring of empty street, walls, a ribbed dome
  that cannot be hooked, an open field in the middle crossed by a ruler bridge, a few pads hung from
  the dome, and slow paper planes you can hook and ride (the solo planes too).
- **Doodle Mexico**: a sun-baked pueblo. A plaza with a fountain and a giant sombrero floating over it,
  a bandstand where three mariachis never stop playing, a church with a bell tower you can climb and
  a domed second tower, adobe houses with roof stairs, papel picado strung across the square, a
  market of striped stalls and hanging piñatas, a taco cart, cacti and mesas all around. Pots, crates,
  barrels, cacti and piñatas all break under bullets, blades and blasts; piñatas drop tacos, which are
  the health pickups here. The map plays its own mariachi waltz.

Pick the map on the main menu for solo; the host picks it in the lobby for a match, and everyone
starts in a different spot.

## Enemies

Grunts, rushers, bombers, snipers with dodgeable lasers, flyers, heavies and shield bearers. Bosses
rotate: The Doodler, The Eraser and The Inkblot, each with its own moves.

## How the look works

The scene renders to a buffer holding shade, an ink id and view-space normals plus a float depth.
A post pass draws outlines from an inverse-depth Laplacian, adds surface-following hatching, paper
grain, ruled lines and the red margin. Wobble is static so nothing flickers.
