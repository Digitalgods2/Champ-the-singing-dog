# CHAMP: THE SINGING DOG

A browser arcade game about a pudgy, cheese-obsessed dog, the squirrels trying
to rob him, and the one defensive manoeuvre he has available.

Runs locally in any modern desktop browser. No server, no accounts, no APIs, no
external services, no third-party assets.

---

## Launch

**Easiest — just open it:**

```
Double-click index.html
```

Works straight off the disk. On `file://` the game loads its assets from
`assets/bundle.js`, a pre-baked copy of the same art and audio embedded as data
URIs, because Chrome blocks `fetch()` on local files.

**Preferred — serve the folder:**

```bash
cd Champy
python -m http.server 8000
# then open http://localhost:8000
```

Over http the game loads the real files in `assets/` and skips the bundle
entirely. Faster startup, and the assets stay individually editable.

Click or press a key once to enable sound (browsers require a gesture before
audio can start).

**As a desktop app:** see [Desktop builds](#desktop-builds) below — the packaged
version needs no browser and starts with music already playing.

---

## Desktop builds

The game also ships as a standalone Windows/macOS app via Electron. The game
code is identical — Electron only provides the cabinet around it.

```bash
npm install          # once
npm start            # run the desktop app from source
npm run dist:win     # -> dist/CHAMP-Setup-1.0.0.exe  and  CHAMP-Portable-1.0.0.exe
npm run dist:mac     # -> dist/CHAMP-1.0.0-universal.dmg   (must be run ON macOS)
npm run smoke        # boot it, verify the game came up, print a report, exit
```

Two Windows artifacts are produced: an **NSIS installer** (choose a folder,
desktop shortcut, appears in Add/Remove Programs) and a **portable exe** that
runs from anywhere with no install. Both are ~110 MB, because Electron carries
its own copy of Chromium.

### What the shell adds

| | Browser | Desktop app |
|---|---|---|
| Asset path | `file://` uses the 15 MB base64 bundle | reads the real files — bundle excluded from the build |
| Autoplay | blocked until you click; prompt shown | disabled, so demo music starts on its own |
| Background tabs | `requestAnimationFrame` throttles to zero | `backgroundThrottling: false`, loop keeps running |
| Fullscreen | browser's own F11 | F11, plus a frameless maximised window on launch |
| Quit | close the tab | Ctrl+Q / Alt+F4 (Cmd+Q on macOS) |

`electron/main.js` serves the folder over a custom `champ://` scheme rather than
`file://`. That single change is what lets `fetch()` work, which is why the app
takes the same asset path as an http server. `electron/preload.js` exposes
nothing privileged — only a `CHAMP_NATIVE` flag so the help screen can print the
right way to quit.

### Signing

Builds are unsigned. Windows shows a SmartScreen warning on first run
("More info" → "Run anyway"); macOS Gatekeeper will refuse an unsigned `.dmg`
outright. Fine for personal use, not for public distribution — that needs an
Authenticode certificate (Windows) and an Apple Developer ID plus notarisation.

### Cross-building

`dist:win` runs anywhere. `dist:mac` **must run on macOS** — electron-builder
cannot produce a `.dmg` from Windows.

`.github/workflows/build.yml` handles that on a free `macos-latest` runner. Two
ways to fire it:

```bash
# artifacts only -- Actions tab -> "desktop builds" -> Run workflow
# or, artifacts plus a draft release:
git tag v1.0.0
git push origin v1.0.0
```

The macOS job builds a universal `.dmg` (Intel + Apple Silicon in one file), the
Windows job builds the installer and portable exe, and on a tag a third job
collects both into a **draft** release. Draft on purpose: nothing is public
until you have downloaded the builds and confirmed they run.

Both `dist:*` scripts pass `--publish never`. Without it electron-builder
notices the tag and a token in the CI environment and publishes a release on its
own, which is a surprising thing for a build command to do.

### Running an unsigned build

Neither artifact is signed, so both operating systems object on first launch:

| | What you see | What to do |
|---|---|---|
| Windows | "Windows protected your PC" | More info → Run anyway |
| macOS | "CHAMP is damaged and can't be opened" | `xattr -dr com.apple.quarantine /Applications/CHAMP*.app` |

The macOS message is misleading — the app is fine, Gatekeeper just refuses
anything un-notarised. Removing the quarantine attribute is the standard
workaround. Doing it properly costs $99/yr for an Apple Developer ID; Windows
Authenticode certificates are a few hundred a year.

The macOS build **is** ad-hoc signed, via `"identity": "-"`. That matters more
than it sounds. With `"identity": null` electron-builder skips signing entirely
and the bundle ends up with no sealed resources and the wrong identifier:

```
Identifier=Electron          Sealed Resources=none
codesign --verify --strict:  code object is not signed at all
spctl -a:                    rejected — source=no usable signature
```

In that state `xattr -dr com.apple.quarantine` does not reliably rescue it. With
ad-hoc signing the bundle verifies (`Identifier=com.digitalgods.champ`, sealed
resources v2), Gatekeeper still declines to *assess* it — ad-hoc is not a trusted
authority — but removing the quarantine attribute then works, which is what the
table above depends on.

`build/entitlements.mac.plist` goes with it: ad-hoc signing under the hardened
runtime trips library validation, and V8 needs JIT permissions. Verified end to
end on an M-series Mac — quarantine applied, workaround applied, app launched.

### Icons

`build/icon.png` (1024×1024) and `build/icon.ico` are generated from Champ's own
sprite rig by `python tools/gen_icon.py`, so the icon updates whenever the
character art does.

---

## Controls

| Input | Action |
|---|---|
| Arrow keys / WASD | Move, climb ladders |
| Space | Jump (forgiving — works briefly after leaving a ledge, and buffers just before landing) |
| Down + Space | Drop through a one-way platform |
| Z | Pass a gas cloud (fires *behind* you) |
| **J** | **Auto-aim gas** — turns Champ around so the cloud lands in the nearest enemy's face |
| **V or L** | **Jet blast** — needs red cheddar |
| **Down + V** | **Rocket jump** — fire straight down and launch |
| X or K | Silent sniff — reveals fake cheese and lying signs, breaks distractions. Also taps the beat during songs. |
| Down + X | Dig for buried cheese |
| Enter | Start / pause |
| C or 5 | Insert coin |
| **Esc** | **Quit the current game, back to the title screen** |
| **H or F1** | **Help & controls screen** (works mid-game too) |
| **T** | **High score table** |
| M | Mute |
| `[` `]` | Volume down / up |
| A-Z 0-9 | Type your initials on the high-score screen |
| **Mouse** | **Click the speaker or drag the volume slider** (bottom-right, on every screen) |
| R | End game (from pause) |
| ` (backtick) | Debug menu — **only during play**, never reachable from the front end |

To exit completely, close the browser tab.

Gamepads are supported: d-pad or left stick to move, A jump, X gas, RB jet,
B/Y sniff, Start, Select for coin, LB help.

---

## The cheese

Cheese is both the objective and the reward. A stage ends when every piece has
been *resolved* — collected, stolen away, or destroyed.

| Type | Points | Effect |
|---|---|---|
| Crumb | 10 | — |
| Cube | 50 | — |
| Wedge | 100 | Restores one nerve pip |
| Wheel | 500 | Nerve pip, **yellow** gas ×3, triggers a song |
| Singing cheese | 1,000 | Nerve pip, **blue** gas ×3, longer song |
| Golden cheese | 2,500 | **Super Sniffer Mode**, **rainbow** gas ×2, big song |
| **Red cheddar** | **1,500** | **3 jet blasts** — the fuel for the jet |
| Legendary moon cheese | 5,000 | End of Stage 8 |
| Fake cheese | −100 | Not cheese. Sniff to expose it first. |

Collecting several pieces within two seconds builds a **cheese chain**
multiplier up to ×8.

**Super Sniffer Mode** (≈14s from golden cheese): hidden cheese becomes visible,
fake cheese flashes, Champ moves ~14% faster, gas clouds are 35% larger and
recharge faster, and squirrels carrying cheese are highlighted.

Champ's nose pulses brighter and faster the closer the nearest cheese is —
including cheese that is still hidden. That is the hint that something is
buried nearby.

---

## Gas clouds

Champ lifts his tail, a cloud blooms *behind* him and expands for about a
second. There is a ~1.15s cooldown, so it is a timed attack rather than a held
button.

Two ways to aim it:

- **Z** fires straight backward from wherever Champ is facing — full manual
  control, for lining up a shot or catching a group.
- **J** aims it for you. It finds the nearest squirrel or boss within about 8
  tiles, spins Champ around so his tail points at them, and fires. No more
  turning around first. Out of range it just fires normally and leaves his
  facing alone.

A squirrel touching the cloud is stunned immediately and starts accumulating
"dose" based on how deep inside it is — a glancing hit only stuns, a squirrel
caught in the middle is defeated. Defeating several with one cloud escalates:
DOUBLE PUFF (300) → TRIPLE (800) → QUAD (1,600) → PUFF MASTER (3,000).

| Cloud | Effect |
|---|---|
| Green | Standard — stuns, then defeats |
| Blue | Freezes squirrels for 3.5s |
| Yellow | Forces carriers to drop stolen cheese (+500) |
| Purple | Confuses — they run the wrong way |
| Rainbow | Large radius, defeats everything it reaches |

Gas clouds never affect turtles or llamas.

### Jet blast

Red cheddar fuels a second, far stronger weapon. Press **V** and Champ fires
a concentrated stream about five tiles long that **pierces** everything in its
path and defeats it outright — no dose to build up, no survivors — and blows
acorns out of the air. Against the boss it counts double.

The recoil is the real prize. Firing backward kicks Champ forward at 980px/s,
faster than he can run. Hold **Down + V** to fire straight at the floor and
**rocket jump** roughly 3.7 tiles — half again a normal jump — which is how you
reach cheese that is otherwise unreachable, and why hunting for cheddar is
worth the detour.

Three charges per pickup, a 2s cooldown, and no fuel means no jet. The HUD shows
the tank as red pips.

| | Jump | Rocket jump |
|---|---|---|
| Height | 2.4 tiles | **3.7 tiles** |
| Tapped | 0.9 tiles | — |

---

## Sound controls

A speaker button and volume slider sit in the **bottom-right corner of every
screen** — title, gameplay, menus. Click the speaker to mute, click or drag the
slider to set the level. It fades back when idle and brightens on hover, and is
drawn above the CRT pass so the corner vignette cannot dim it into
illegibility.

`M` mutes and `[` / `]` step the volume; the widget lights up to acknowledge
either. Your setting is saved to localStorage and restored next launch.

The canvas is sized to leave room for the controls hint below it, so the bottom
of the screen — and therefore this widget — is always reachable rather than
scrolled off the window.

---

## Music

| Where | What |
|---|---|
| Attract / demo | `assets/demo-theme.mp3` — a supplied track (2:35), looped |
| Stage 1-6 | `stage` — sequenced live in Web Audio |
| Stage 4, 7 | `factory` |
| Stage 8 | `boss` |

The demo track is the one exception to "all audio is generated": it is a
hand-supplied file, loaded from the top of `assets/`. Drop any `.mp3`, `.ogg`
or `.m4a` there and the bundler picks it up automatically; point `MUSIC` in
`src/core/assets.js` at it to use it. If the file is missing the demo silently
falls back to the sequenced stage theme, so the game still boots.

**Browsers will not play audio until the page has been interacted with**, and
the attract loop starts on a timer long before that happens. So the demo keeps
retrying its music every frame until the context is actually available, every
gesture gets a chance to resume a suspended context, and a blinking *CLICK
ANYWHERE TO ENABLE SOUND* prompt appears until it is running — silence is
explained rather than mysterious.

Sequenced themes are used everywhere else because they loop seamlessly and
speed up as the stage timer runs down — something a fixed audio file cannot do.

---

## Squirrels

Every attack is telegraphed (a flashing `!` appears above the squirrel) and
every trick is temporary or reversible. When multiple squirrels share the same
platform tier, their obstacle jumps are staggered by a quarter-beat so they do
not move in artificial lockstep.

| Type | Score | Behaviour |
|---|---|---|
| **Sneaky** | 100 | Runs at loose cheese, grabs it, hauls it to an escape hole |
| **Acorn Tosser** | 150 | Lobs bouncing acorns from a perch; telegraphs each throw |
| **Decoy** | 200 | Drops fake cheese as bait and taunts from a safe distance |
| **Tunnel** | 250 | Ducks into one hole and pops out of another, cheese in hand |
| **Glider** | 300 | Perches above and parachutes down using its tail |
| **Foreman** | 400 | Runs between switches and flips them, rearranging the stage |
| **Golden-Tail** | 500 | Fast and greedy; defeating it drops everything it stole (+400 each) |
| **The Great Nutbrain** | 2,500 | Final boss |

Touching a squirrel costs a **nerve pip**, not a life. Three pips; lose all
three and the life goes. Pips refill from wedge cheese and better.

### The boss

The Great Nutbrain has no health bar. It paces in front of the moon-cheese
vault, rolls giant acorns, sends in minions, and scrambles the direction signs.
Each gas-cloud hit makes it panic and bark a *wrong order* at its own defences,
which flips one of its own switches. Three confusions and it unlocks its own
vault — then Champ takes the moon cheese.

There are two routes in: confuse the boss three times, or arm all three vault
switches yourself. The vault locks **latch** — they are bolts being drawn back,
not toggles. (As toggles, standing on one flipped it on and off every 0.6s and
the vault could never be opened at all.)

---

## Friendly animals

Both always flash a clear signal before helping.

**Turtles** — slow, helpful, and sometimes forgetful (some turn around
mid-journey for no reason).
- *Point*: indicates the nearest cheese
- *Ferry*: acts as a moving platform across water (+250)
- *Reveal*: uncovers hidden cheese nearby (+150)

**Llamas** — they can see what Champ cannot from up high.
- *Point*: reveals distant cheese and scares off weaker squirrels (+150)
- *Bridge*: lowers its neck into a temporary platform (+250)
- *Spit*: spits at a switch to open a door (+200)

---

## Singing

Finding important cheese pauses the action: Champ tilts his head up and sings a
short electronic melody. Tap **X** on the beat — each hit is worth 250, and a
flawless performance adds 1,500, makes Champ celebrate, and causes stunned
squirrels to drop their cheese and wander off confused.

Four melodies, one per cheese tier. Any melody you have already heard can be
skipped with Enter, so repeats never slow the pace.

---

## Stages

| # | Name | Introduces |
|---|---|---|
| 1 | Cheddar Trail | Movement, jumping, ladders, sniffing, gas clouds |
| 2 | Turtle Creek | Water, turtle ferries, drifting cheese |
| 3 | Llama Lookout | Tall climbs, gliding squirrels, llama spotters |
| 4 | The Stairway Scramble | Interlocking girders, elevators, Foreman squirrels |
| 5 | Forest of False Cheese | Fake cheese, hollow trunks, lying signs, Decoys |
| 6 | The Underground Burrows | Diggable dirt, connected holes, Tunnel squirrels |
| 7 | Cheese Factory Panic | Conveyors, disposal chutes, machinery, switch wars |
| 8 | The Great Moon-Cheese Vault | Multi-level fortress, The Great Nutbrain |

### Progress rewards

Champ earns lives by personally collecting cheese. Cheese stolen or destroyed
can still resolve the stage, but does not advance these rewards. Progress and
claimed rewards survive a lost life, so a respawn never erases the work already
done.

| Stage | Extra-life milestones | Time extensions |
|---|---:|---:|
| 1 | 8 cheese | - |
| 2 | 9 cheese | - |
| 3 | 8 cheese | - |
| 4 | 8 cheese | - |
| 5 | 6 cheese | +10s at 4 cheese |
| 6 | 6 cheese | +10s at 3 and 7 cheese |
| 7 | 6 and 9 cheese | +15s at 4 and 8 cheese |
| 8 | 4 and 8 cheese | +20s at 3 and 6 cheese |

Clearing Stage 8 loops back to Stage 1 with faster squirrels, extra fake
cheese, a shorter timer, and a higher score multiplier (×2, ×3, …).

### Level design rule: the 3-row tier grid

Champ is 116px tall on 96px tiles — **1.21 tiles**, so standing on a surface his
body fills the *two* rows above it. Walkable tiers must therefore be at least
**3 rows apart**. Any closer and he physically cannot fit, and the level walls
itself off.

Every stage is verified against this: a flood-fill over standable tiles
(walking, ladders, a 2-tile jump arc, falls, and required headroom) confirms
every non-fake piece of cheese and every switch is reachable from the spawn
point. Four soft-locks were caught this way:

| Stage | Fault |
|---|---|
| 2 | Upper tiers had no ladder access at all — 4 pieces of cheese unreachable |
| 5 | A tree trunk walled Champ onto the left of the map, every ladder on the far side |
| 7 | Tiers stacked every 2 rows — **31** surfaces with no headroom; Champ could not leave his starting column |
| 8 | Same 2-row stacking, plus the row-3 platform capping the row-5 one |

Stages 4, 6, 7 and 8 were rebuilt on a rows 3 / 6 / 9 tier grid.

---

## Front end

**Help & controls** — press **H** or **F1** from any screen, including
mid-game. Lists every key, explains how to quit, describes the jet, and shows
the whole cast illustrated.

**High scores** — press **T** from the title or insert-coin screen. The table is
shown after *every* game, whether you ranked or not.

An initials entry appears whenever your score makes the top eight. You can just
**type your initials** on the keyboard — Backspace corrects, Enter files it —
or scroll each letter with the arrow keys if you prefer. Up runs A → B → C.

The game **remembers the initials you used last time** and pre-fills them, so a
returning player only has to press Enter. Scores and your name persist in
localStorage; if storage is blocked the table still works for the session and
says so.

The default table tops out at 12,000 and bottoms at 500, so clearing even one
stage comfortably ranks.

---

## Scoring

**Awards** — cheese (with chain multiplier), squirrels defeated, multi-squirrel
puff combos, recovered cheese (+400), forcing a carrier to drop (+500), helping
turtles and llamas (+150–250), secrets found (+750), making a squirrel trigger
its own trap (+600), stage clear (+2,000), collecting every piece (+5,000),
and 25 per second left on the clock.

**Penalties** — a squirrel escaping with cheese (−250), touching fake cheese
(−100), a performance interrupted (−300), cheese lost down a disposal chute
(−400). Score never drops below zero.

**Extra life** every 50,000 points, plus the stage-specific cheese milestones
listed above. Later stages also award extended play as cheese is secured.

Three lives. A life is lost to a pit, water, spikes, a crushing hazard, the
timer running out, or having all three nerve pips knocked out. Collected cheese
and score are kept across a death; hazards and enemies reset.

---

## File structure

```
Champy/
├── index.html              entry point, script load order
├── css/style.css           cabinet chrome around the canvas
├── package.json            Electron app + electron-builder config
│
├── electron/
│   ├── main.js             desktop shell: champ:// protocol, window, smoke test
│   └── preload.js          the one bridge -- a CHAMP_NATIVE flag, nothing more
├── build/icon.png|.ico     app icon, generated from the sprite rig
│
├── src/
│   ├── core/
│   │   ├── util.js         math, RNG, animation player
│   │   ├── storage.js      high-score table (localStorage + fallback)
│   │   ├── input.js        keyboard + gamepad -> named actions
│   │   ├── assets.js       loader (raw files or file:// bundle)
│   │   ├── audio.js        WAV playback + live music sequencer
│   │   └── render.js       canvas, scaling, text, CRT pass
│   ├── game/
│   │   ├── tiles.js        tile vocabulary and queries
│   │   ├── physics.js      axis-separated AABB collision
│   │   ├── levels.js       all 8 stages as ASCII maps + entity lists
│   │   ├── scoring.js      score, penalties, combos, extra lives
│   │   ├── cheese.js       cheese types, effects, chain multiplier
│   │   ├── gas.js          gas clouds
│   │   ├── props.js        acorns, switches, elevators, signs, particles
│   │   ├── champ.js        the player
│   │   ├── squirrels.js    seven enemy brains
│   │   ├── friends.js      turtles and llamas
│   │   ├── boss.js         The Great Nutbrain
│   │   ├── singing.js      rhythm performances
│   │   ├── world.js        stage state, update order, collision rules
│   │   ├── hud.js          status strip and overlays
│   │   ├── debug.js        hidden developer menu
│   │   └── states.js       front end + attract-mode bot
│   └── main.js             boot, asset load, fixed-step loop
│
├── tools/                  ASSET SOURCE -- see below
│   ├── veclib.py           vector drawing / supersampling / sheet packing
│   ├── art_champ.py        Champ's rig (65 frames)
│   ├── art_cast.py         squirrels, turtle, llama, boss (160 frames)
│   ├── art_items.py        cheese, gas, tiles, props, backdrops (103 frames)
│   ├── gen_sprites.py      builds spritesheets + manifest
│   ├── gen_audio.py        synthesises 54 WAV sound effects
│   ├── gen_icon.py         builds the desktop app icon from Champ's rig
│   └── bundle_assets.py    bakes the file:// fallback bundle
│
└── assets/                 GENERATED -- do not hand-edit
    ├── sprites/*.png+json  3 packed sheets, 328 frames
    ├── audio/*.wav         54 sound effects
    ├── backgrounds/*.jpg   8 stage backdrops
    ├── manifest.json       animation tables
    └── bundle.js           file:// fallback (9.4 MB)
```

### Regenerating assets

Everything in `assets/` is generated from the Python sources in `tools/`, so
the art and audio are versioned as readable, editable source rather than opaque
binaries. Requires `Pillow` and `numpy`.

```bash
python tools/gen_sprites.py     # ~80s, writes sheets + manifest
python tools/gen_audio.py       # ~5s,  writes 54 WAVs
python tools/bundle_assets.py   # rebuilds the file:// bundle
```

Change Champ's proportions in one line of `art_champ.py` and all 65 of his
frames update consistently — that is the point of building him as a rig.

---

## Debug mode

Press **`** (backtick) during play. Hidden from the title and attract screens.

Stage select · grant any gas upgrade · show collision boxes · freeze squirrels ·
invulnerability · reveal all cheese · skip stage · toggle scanlines.

---

## Notes on the visual direction

The original brief asked for a late-1970s cabinet: chunky low-resolution pixel
art, nearest-neighbour upscaling, heavy scanlines. That was built first and then
replaced on request with high-resolution artwork.

What it is now: a **1920×1080 internal resolution** with smooth scaling, 96px
tiles, and vector-drawn cel-shaded characters (Champ's cell alone is 200×160)
rendered at 4× supersampling and downsampled with LANCZOS. The arcade *feel* is
kept — neon on near-black, bold silhouettes, glow, a restrained scanline and
vignette pass, cabinet front end, three lives, attract mode — but the art is
modern-fidelity rather than 8-bit. Scanlines can be toggled off in the debug
menu.

---

## Known limitations

- **Bundle size.** `assets/bundle.js` is 14.5 MB because it inlines every PNG,
  WAV and the 3.5 MB demo MP3 as base64. Only used on `file://`; serving over
  http skips it entirely. It only loads on `file://`; serving over http skips it. First
  load off the disk takes a second or two to parse.
- **Audio needs a gesture.** No sound until you click or press a key — a browser
  policy, not a bug. The title screen plays a blip once it unlocks.
- **Music is synthesised, not baked.** Sound effects are real WAV files; the
  stage/factory/boss/title themes are sequenced live in Web Audio so they loop
  seamlessly and speed up as the timer runs down. There are four themes, not one
  per stage.
- **Text uses system fonts.** A heavy sans stack (Arial Black → Impact →
  system-ui) with layered strokes and glow rather than a bundled font file, so
  glyph shapes vary slightly between machines. No font is redistributed.
- **The attract-mode bot plays, but not well.** It routes over ladders, gives up
  on targets it cannot reach, avoids water and spikes, arms vault switches, and
  closes on the boss before puffing. Over a minute it collects roughly half a
  stage — it cleared Stage 7 outright (10/10, 16,880) and opens the vault on
  Stage 8, but it is a demo, not a speedrunner. It is weakest on Stage 4's
  girder maze, where it tends to stay on two tiers.
- **Slopes are stairs.** The tile vocabulary has no true sloped tile; the
  "sliding down slopes" animation exists and plays, but level geometry uses
  stepped platforms.
- **Squirrels do not use ladders.** They hop and chase along their own level and
  turn at ledges, so cheese on a distant floor is safe from them.
- **No mobile/touch controls.** Keyboard or gamepad only.
- **Caching is handled, but only via the build step.** `bundle_assets.py` stamps
  every `<script src>` in `index.html` with a version derived from the newest
  source file, and asset URLs carry the manifest version, so a normal reload
  picks up both. The loader also refetches any spritesheet whose dimensions
  disagree with the manifest. If you edit `src/*.js` by hand *without* re-running
  `bundle_assets.py`, hard-refresh with Ctrl+Shift+R.
- **Cheese carried off screen is gone for good.** That is intentional — it is
  what guarantees a stage can always end and never soft-locks — but it does mean
  a badly-timed loss is unrecoverable within that stage.

---

## Originality

All artwork is generated from original vector code in `tools/`. All *sound
effects* are synthesised from oscillators and filtered noise in
`tools/gen_audio.py` — no samples or recordings.

The one exception is `assets/demo-theme.mp3`, the demo-mode music, which was
supplied by the project owner. Everything else in `assets/` is generated. No characters, sprites, music,
layouts, or mechanics are reproduced from any existing game. Nothing is fetched
from the network at runtime.

## License

Champ: The Singing Dog is free and open source under the **MIT License**. The full text is in the [LICENSE](LICENSE) file.

Copyright (c) 2026 Digital Gods

In plain terms:

- **You may** use, copy, change and share it, and include it in your own projects, including commercial ones, free of charge.
- **You must** keep the copyright line above ("Copyright (c) 2026 Digital Gods") and the license text with every copy you share and in any project that includes all or a substantial part of this code.
- **No warranty:** the software comes as is, and the authors are not liable for any problem it causes.
- **One exception:** `assets/demo-theme.mp3`, the demo-mode music, is not covered by this license. It belongs to its owner and is included only so the game can play it.

This summary is for convenience. If it differs from the [LICENSE](LICENSE) file, the LICENSE file is what applies.
