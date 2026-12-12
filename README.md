# Asteroids — three.js

A classic Asteroids clone in the browser: drift, shoot, break rocks, survive escalating
waves. Built with **three.js r187 + TypeScript + Vite**. All visuals are procedural (no
assets) and all audio is synthesized with WebAudio (no sound files).

![Asteroids gameplay — ship thrusting through an asteroid field](m4-screenshot.png)

**▶ Live playtest:** <https://bottlemonk.github.io/asteroids/> — also runs from the `gh-pages` branch of this repo.

## Play

| Key | Action |
| --- | --- |
| `←` / `→` or `A` / `D` | Rotate |
| `↑` or `W` | Thrust |
| `Space` | Fire · start · restart |
| `V` | Toggle retro wireframe renderer |

- **Rules:** 3 lives. Destroyed ships respawn after a 1.5 s pause with 3 s of blinking
  invulnerability. Big rocks split into two smaller ones; clearing the field advances the wave.
- **Waves:** wave N spawns N + 2 large rocks; asteroid speed grows +5 % per wave, capped +60 %.
- **Scoring:** large 20 · medium 50 · small 100. Extra life every 10,000 points.
- **High score:** persists in `localStorage`.

## Run

```bash
npm install
npm run dev        # dev server at http://localhost:5173
```

Requires Node 20+ (developed on Node 24).

## Build & deploy

```bash
npm run build      # type-check + static bundle -> dist/
npm run preview    # serve dist/ locally at http://localhost:4173
```

`vite.config.ts` sets `base: './'`, so the built `dist/` works from any path:

- **Netlify / Vercel:** build command `npm run build`, publish directory `dist`.
- **GitHub Pages:** publish `dist/` (or use an action); the relative base handles project pages.
- **Anything else:** upload `dist/` to any static host.

## Verification

Headless-Chrome scripts drive a real browser over the DevTools protocol. With the dev server
running on :5173:

```bash
node scripts/verify-m1.mjs    # ship movement, inertia, wrap
node scripts/verify-m2.mjs    # bullets, split rules, seam collision
node scripts/verify-m3.mjs    # full journey: title -> game over -> restart
node scripts/verify-m4.mjs    # thrust flame, audio, wireframe, shake, render budget
node scripts/verify-m5.mjs    # 10-min soak: FPS + pool/heap stability (dev hooks)
node scripts/verify-prod.mjs  # production build check (needs `npm run preview`)
node scripts/playtest-bot.mjs # turret-bot playtest for tuning data
```

`verify-prod.mjs` expects the preview server on :4173. All scripts honour `CHROME_BIN`
(defaults to macOS Chrome).

## Project structure

```
src/
  config.ts            every gameplay tunable (speed, size, scoring, waves, particles)
  main.ts              bootstrap: scene rig, game, fixed loop, dev debug hooks
  game/                Game orchestration, state machine, input intent, fixed-timestep loop
  entities/            Ship, Bullet, Asteroid, ParticleSystem (pooled)
  systems/             physics, collision (wrapped space), bullets, asteroids, waves, scoring
  render/              SceneRig (camera fit, starfield, shake, renderer.info) + Hud overlay
  audio/               Sfx (synthesized WebAudio: fire, explosions, death, thrust loop)
scripts/               headless verification + playtest tooling
```

## Design notes

- **Fixed timestep.** Simulation advances in exact 1/60 s steps with an accumulator, so
  physics is stable regardless of display refresh rate.
- **Pooling.** Bullets, asteroids and particles are pre-allocated pools; geometry variants are
  built once. Nothing allocates on the hot path.
- **2.5D.** The playfield is a 2D plane under a fixed top-down camera; three.js supplies the
  lighting, geometry and particle rendering, keeping the simulation simple.
- **Wrapped collisions.** Collision deltas are taken the short way around the screen seam, so
  shots and rocks that cross an edge still connect.
- **Headless-input quirk.** In headless Chrome, an un-consumed keydown can stall frame
  production; the input layer calls `preventDefault()` on every keydown (correct for a
  fullscreen game) so tests stay stable.
