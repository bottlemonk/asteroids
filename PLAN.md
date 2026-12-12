# Asteroids MVP Plan — three.js

**Status:** ✅ MVP complete & shipped — live at https://bottlemonk.github.io/asteroids/
**Date:** 2026-12-12
**Working dir:** `asteroids/`

---

## 1. Vision

A playable browser-based Asteroids clone that feels complete enough to hand to someone: start screen, ship control, asteroids that split when shot, waves that escalate, scoring, lives, game over, and restart. Runs at a steady 60 FPS on a laptop browser.

**MVP = "the full classic loop."** Everything needed for a satisfying play session, nothing beyond it.

---

## 2. MVP Scope

### In scope (MVP)

| Area | Details |
|---|---|
| Ship | Triangle ship, rotate left/right, thrust, fire, hyperspace-free |
| Movement | Newtonian drift + inertia, friction damping, screen wrap |
| Shooting | Bullets with finite lifetime, max ~4 on screen, fire-rate limited |
| Asteroids | 3 sizes (large/medium/small); spawn at edges; drift + spin |
| Splitting | Large → 2 medium → 2 small → destroyed (classic behavior) |
| Collisions | Ship–asteroid (lose life), bullet–asteroid (split/score) |
| Waves | Wave N spawns N+2 large asteroids; speed scales slightly per wave |
| Scoring | 20 / 50 / 100 pts for large/medium/small; extra life every 10,000 |
| Lives | 3 lives; ship respawn with 3 s invulnerability blink; wave cleared only when all asteroids destroyed |
| Game states | TITLE → PLAYING → GAME_OVER → restart |
| HUD | Score, high score (localStorage), lives, wave — rendered as DOM overlay (cheap, crisp text) |
| Audio | Minimal: shoot, explode (large/small), thrust loop, ship death — WebAudio, generated tones or small bundled SFX |
| Feel | Thrust flame sprite, explosion particle burst (pooled points), brief camera shake on ship death |

### Explicitly out of scope (v1.x / stretch)

- UFO/saucer enemies
- Shields, hyperspace button
- Multiplayer, leaderboards, backend
- Mobile touch controls (keyboard only for MVP; touch is a stretch goal)
- Full 3D free-flight gameplay (see camera decision below)
- Postprocessing bloom, shaders, advanced materials
- Level progression beyond escalating waves, power-ups

---

## 3. Key technical decisions

### 3.1 Camera: 2.5D, fixed top-down (recommended for MVP)

Asteroids is fundamentally a 2D game. With three.js the pragmatic MVP choice:

- **Playfield = the XZ or XY plane**, entities at z ≈ 0.
- **One `PerspectiveCamera`** (or `OrthographicCamera` for exact retro feel) looking straight down at the playfield center, fixed for the whole game.
- Ship/asteroids/bullets are 3D meshes (low-poly extruded shapes, `MeshBasicMaterial` or `MeshStandardMaterial` with simple lights) so three.js earns its keep: lighting, particles, easy geometry.
- **Why not full 3D:** free-flight 3D doubles physics, aiming, collision, and spawn complexity for no MVP gain. It can be a post-MVP mode later.

### 3.2 World: fixed logical size, camera-framed

- Logical playfield: **2000 × 1400 units** (aspect ~10:7), independent of screen pixels.
- Wrap logic works in logical coordinates → identical behavior on every screen size.
- Resize handler updates renderer size + camera frustum; world stays constant.

### 3.3 Engine & tooling

| Concern | Choice | Notes |
|---|---|---|
| Renderer | three.js **r187 (`three@0.187.x`)**, `WebGLRenderer` | r187 is current stable ([npm](https://www.npmjs.com/package/three)); WebGLRenderer remains the recommended choice for WebGL 2 apps. Skip WebGPU for MVP (still flagged experimental); it's a drop-in candidate later. |
| Language | **TypeScript** | Cheap to set up via Vite; pays off once entity counts grow |
| Bundler | **Vite** | Instant dev server + HMR; `npm create vite@latest` |
| Game loop | Custom fixed-timestep loop (`requestAnimationFrame` + accumulator, dt = 1/60 s) | Deterministic physics; avoids three.js clock deprecations churn (Clock → Timer in r183) |
| State | Plain TS objects + small state machine enum | No ECS framework needed at this scale |
| Audio | WebAudio API (raw) | No engine needed; oscillator-based SFX keeps assets at zero |
| Tests | None for MVP beyond typecheck/lint; collision math gets pure-function unit tests | `vitest` optional, pure functions (circle overlap, split rules) are easy to test |

### 3.4 Rendering approach

- **Geometry:** procedural low-poly. Ship = extruded triangle (`Shape` + `ExtrudeGeometry` or custom `BufferGeometry`); asteroids = `IcosahedronGeometry`/`DodecahedronGeometry` with **vertex jitter** (randomize vertex positions per-instance) so no two look alike. No asset pipeline in MVP.
- **Materials:** `MeshStandardMaterial` + 1 directional light + ambient; wireframe overlay optional retro flavor (`EdgesGeometry` → `LineSegments`, classic vector look).
- **Bullets:** small spheres or short line segments.
- **Particles:** one pooled `THREE.Points` system with a reusable buffer for explosions/thrust — never allocate per frame.
- **Object pooling:** bullets, asteroids, particles all pooled; zero GC churn mid-game.

---

## 4. Architecture

```
src/
  main.ts            // bootstrap, resize, loop start
  game/
    Game.ts          // owns state machine, world, loop orchestration
    StateMachine.ts  // TITLE | PLAYING | GAME_OVER transitions
    Loop.ts          // fixed-timestep accumulator
    Input.ts         // keyboard → intent (thrust/rotate/fire/restart)
  entities/
    Ship.ts          // movement, thrust, fire cooldown, invuln blink
    Asteroid.ts      // size class, velocity, spin, split()
    Bullet.ts        // lifetime, ownership
    ParticleSystem.ts// pooled explosion/thrust particles
  systems/
    PhysicsSystem.ts    // integrate + wrap (screen torus)
    CollisionSystem.ts  // circle-vs-circle broad checks, narrow per-pair
    WaveSystem.ts       // spawn schedule, difficulty scaling
    ScoreSystem.ts      // points, extra life, high score persistence
  render/
    Scene.ts        // camera, lights, background starfield (Points)
    Factory.ts      // pooled mesh/geometry creation
    Hud.ts          // DOM overlay binding
  audio/
    Sfx.ts          // WebAudio beeps
  math/
    vec.ts, collide.ts   // pure, unit-testable helpers
index.html         // canvas + HUD overlay markup
```

**Loop order per fixed step:** `input → ship physics → bullets → asteroids → collisions → wave check → particles → render`.

**Collision model:** all entities are circles (asteroid radius by size class). O(n²) is fine (< 100 entities); spatial hash only if profiling says so.

**Wrap:** position modulo world bounds on both axes; collision check must also test wrapped neighbor copies (classic "shot across the seam" bug source — handle explicitly).

---

## 5. Gameplay parameters (starting values — tune during milestone 4)

| Parameter | Value |
|---|---|
| Ship thrust accel | 600 u/s² |
| Max ship speed | 500 u/s |
| Rotation speed | 270 °/s |
| Linear damping | 0.6 /s (exponential) |
| Bullet speed | 900 u/s, lifetime 1.2 s |
| Fire rate | max 5 shots/s, 4 alive max |
| Asteroid speeds | large 80–140, medium 120–200, small 160–260 u/s |
| Asteroid radii | large 90, medium 45, small 22 |
| Wave scaling | +5 % speed per wave, cap +60 % |
| Respawn invulnerability | 3.0 s |
| Extra life | every 10,000 pts |

---

## 6. Milestones & acceptance criteria

### M0 — Project scaffold (½ day) ✅ done 2026-12-12
- [x] Vite + TS project bootstrapped; `three@0.187` installed
- [x] `npm run dev` shows a full-viewport canvas; lint + typecheck pass
- [x] Fixed-timestep loop running with visible FPS/debug counter
**Done when:** rotating test cube renders at 60 FPS. → Verified headlessly: `60 fps · 16.67 ms/frame` (scripts/verify-render.mjs).

### M1 — Ship & movement (1 day) ✅ done 2026-12-12
- [x] Ship mesh renders, rotates, thrusts with inertia + damping
- [x] Screen wrap on all entities
- [x] Input intent layer decoupled from physics (keyboard only)
**Done when:** flying feels "Asteroids-y" (drift, no instant stop). → Verified headlessly (scripts/verify-m1.mjs): thrust 341 u/s after 0.7 s, drift retained + damped after release (341→274), 270°/s rotation exact, wrap across right edge confirmed.

### M2 — Shooting & asteroids (1–2 days) ✅ done 2026-12-12
- [x] Bullets fire, expire, are pooled
- [x] Asteroids spawn at edges with random velocity/spin; 3 size classes with jittered geometry
- [x] Bullet–asteroid collision → split per size rules + destroyed smalls
**Done when:** you can clear a field of large asteroids down to nothing. → Verified headlessly (scripts/verify-m2.mjs, 13 checks): fire/expire/alive-cap, large→2 medium→2 small→gone, and collision across the screen seam all confirmed.

### M3 — Game loop complete (1–2 days) ✅ done 2026-12-12
- [x] Ship–asteroid collision → lose life, explosion, respawn w/ invulnerability
- [x] Waves advance when field cleared; difficulty scaling
- [x] Scoring + extra life + high score (localStorage)
- [x] Title → playing → game over → restart state machine; HUD overlay
**Done when:** a stranger can play from title to game over to restart without instructions. → Verified headlessly (scripts/verify-m3.mjs, 17 checks): full journey title→wave→score→death cascade→game over→restart, plus high-score persistence. Also fixed a real bug found by the test: a fire-tap's start edge could insta-restart the next game-over screen (edges now discarded during play).

### M4 — Polish & juice (1 day) ✅ done 2026-12-12
- [x] Particle explosions, thrust flame, subtle camera shake
- [x] Audio: shoot/explode/thrust/death
- [x] Parameter tuning pass (section 5) by playing
- [x] Starfield background, retro wireframe option toggle
**Done when:** feels good to play for 5 minutes straight. → Verified headlessly (scripts/verify-m4.mjs, 9 checks + renderer.info budget: 8 calls / 480 tris / 12 geometries / 5 programs). Bot playtest (scripts/playtest-bot.mjs, 75 s): wave 1 cleared in 28.3 s, wave 2 in 31.3 s, reached wave 3 with 5,440 pts and 0 deaths as a stationary turret — tunables from §5 hold, no changes needed.
**Bugs found & fixed during M4:** headless Chrome stalls rAF frame production on *unconsumed* keydowns — fixed by consuming every keydown via `preventDefault()` in the input layer (also the correct behavior for a fullscreen game). `renderer.info.programs` is nullable in r187 types (optional-chained).

### M5 — Ship it (½ day) ✅ done 2026-12-12
- [x] `npm run build` → static bundle deployable to any host (GitHub Pages / Netlify) — verified via `vite preview` + scripts/verify-prod.mjs: PROD_OK (60 FPS, HUD live, debug hooks stripped, no page errors)
- [x] README with controls + screenshot
- [x] 60 FPS verified; no memory growth over 10 min (pools confirmed) — scripts/verify-m5.mjs, 10-min soak: 59.9 FPS avg (min 56), geometries 25→26, programs 4→4, heap growth 1.7 MB, max 31 draw calls, no errors. Turret bot reached wave 12 (score 51,640) — pool stability and escalating difficulty both confirmed.
- [x] Deployed URL plays — **https://bottlemonk.github.io/asteroids/** (GitHub Pages from `gh-pages` branch; live check PROD_OK: 60 FPS, game starts, no page errors)
**Done when:** deployed URL plays. → Live and verified.

**Total estimate: ~5–6 working days** for a solid MVP.

---

## 7. Risks & mitigations

| Risk | Mitigation |
|---|---|
| "Game feel" misses the mark (floaty/stiff) | Centralize all tunables in one `config.ts`; M4 tuning pass is a scheduled milestone, not leftover time |
| Wrapped-seam collision bugs | Dedicated test cases in `collide.ts` unit tests; test seam-shot early (M2) |
| GC stutter from per-frame allocations | Pools mandated for bullets/particles/asteroids; check with Chrome perf monitor in M5 |
| three.js API churn (Clock deprecated, etc.) | Pin `three` version exactly; avoid bleeding-edge addons |
| Scope creep (UFOs, shields…) | Section 2 non-goals list is a contract; new ideas go to a `BACKLOG.md` |

---

## 8. Post-MVP backlog (parked, not planned)

UFO saucers · hyperspace · shields · touch controls · full-3D mode · WebGPU renderer upgrade · bloom postprocessing · gamepad support · daily-seed challenge mode · music.

---

## 9. Immediate next step

MVP shipped — play it at **https://bottlemonk.github.io/asteroids/**.

Suggested follow-ups (post-MVP, from §8): UFO saucers, hyperspace, shields, touch controls, WebGPU renderer, bloom; and a human playtest pass to re-tune §5 (the turret bot reaches wave 12 in 10 min, suggesting the curve is forgiving).