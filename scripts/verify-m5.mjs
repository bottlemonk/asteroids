/**
 * M5 soak test: plays the game with a turret bot for N seconds while sampling
 * renderer.info and the JS heap. Proves the object pools don't grow unbounded
 * and that frame rate holds — the "no memory growth over 10 min" criterion.
 *
 * Usage: node scripts/verify-m5.mjs [url] [seconds]
 */
import { launchHeadless, sleep } from './lib/cdp.mjs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const durationSec = Number(process.argv[3] ?? 600);

const cdp = await launchHeadless(url);
process.on('exit', () => cdp.close());
const { evaluate, key, pageErrors } = cdp;

const normalizeAngle = (a) => {
  const TAU = Math.PI * 2;
  let d = a % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

/** One round-trip: state + rocks + render stats + heap + FPS badge. */
const snap = () =>
  evaluate(`(() => {
    const d = window.__asteroidsDebug;
    const s = d.getState();
    const rocks = d.getAsteroids();
    const r = d.renderInfo();
    const mem = performance.memory || null;
    return {
      s, rocks, r,
      heap: mem ? mem.usedJSHeapSize : null,
      fps: (document.getElementById('fps')?.textContent) || '',
    };
  })()`);

const tapSpace = async () => {
  await key('keyDown', ' ', 'Space', 32);
  await sleep(60);
  await key('keyUp', ' ', 'Space', 32);
};

await sleep(1500);
await tapSpace(); // start first game
await sleep(400);

const t0 = Date.now();
const samples = [];
let restarts = 0;
let deaths = 0;
let maxWave = 0;
let lastLives = 3;
let lastPhase = 'playing';

while (Date.now() - t0 < durationSec * 1000) {
  const { s, rocks, r, heap, fps } = await snap();

  if (s.phase === 'title') {
    await tapSpace();
    await sleep(350);
    continue;
  }
  if (s.phase === 'gameover') {
    if (lastPhase !== 'gameover') restarts += 1;
    await tapSpace();
    lastLives = 3;
    lastPhase = 'gameover';
    await sleep(450);
    continue;
  }
  lastPhase = 'playing';
  if (s.lives < lastLives) deaths += lastLives - s.lives;
  lastLives = s.lives;
  maxWave = Math.max(maxWave, s.wave);

  // Sample roughly every 15 s (40 samples over 10 min).
  const elapsed = (Date.now() - t0) / 1000;
  if (samples.length === 0 || elapsed >= samples.length * 15) {
    samples.push({
      t: elapsed.toFixed(0),
      fps,
      calls: r.calls,
      triangles: r.triangles,
      geometries: r.geometries,
      programs: r.programs,
      heapMB: heap === null ? null : +(heap / 1048576).toFixed(1),
      wave: s.wave,
      score: s.score,
      phase: s.phase,
    });
  }

  // Turret bot: aim at the nearest rock and fire.
  let intent = { rotateLeft: false, rotateRight: false, thrust: false, fire: false };
  if (rocks.length > 0 && !s.dead) {
    let best = null;
    let bestD = Infinity;
    for (const rock of rocks) {
      const dx = rock.x - s.x;
      const dy = rock.y - s.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = rock;
      }
    }
    const dx = best.x - s.x;
    const dy = best.y - s.y;
    const target = Math.atan2(-dx, dy);
    const delta = normalizeAngle(target - s.angle);
    intent.rotateLeft = delta > 0.12;
    intent.rotateRight = delta < -0.12;
    intent.fire = Math.abs(delta) < 0.35;
  }
  await evaluate(`window.__asteroidsDebug.setIntent(${JSON.stringify(intent)})`);
  await sleep(120);
}

console.log('samples:', samples.length);
for (const x of samples) {
  console.log(
    `t=${String(x.t).padStart(4)}s fps=${String(x.fps).replace(/\s+/g, ' ').padEnd(24)} ` +
      `calls=${x.calls} tris=${x.triangles} geos=${x.geometries} progs=${x.programs} ` +
      `heap=${x.heapMB}MB wave=${x.wave} score=${x.score}`,
  );
}

// Stability checks: after a 60 s warm-up, geometries/programs/heap must not grow.
const settled = samples.filter((x) => Number(x.t) >= 60);
const geos = settled.map((x) => x.geometries);
const progs = settled.map((x) => x.programs);
const heaps = settled.map((x) => x.heapMB).filter((v) => v !== null);
const fpsNums = samples.map((x) => parseFloat(x.fps)).filter((v) => !Number.isNaN(v));

const geoGrowth = geos.length ? Math.max(...geos) - Math.min(...geos) : 0;
const progGrowth = progs.length ? Math.max(...progs) - Math.min(...progs) : 0;
const heapGrowth = heaps.length ? Math.max(...heaps) - heaps[0] : 0;
const fpsAvg = fpsNums.length ? fpsNums.reduce((a, b) => a + b, 0) / fpsNums.length : 0;

console.log('');
console.log(
  `geometry growth after warm-up: ${geoGrowth} (geos ${Math.min(...geos) ?? '-'}..${Math.max(...geos) ?? '-'})`,
);
console.log(
  `program growth after warm-up: ${progGrowth} (progs ${Math.min(...progs) ?? '-'}..${Math.max(...progs) ?? '-'})`,
);
console.log(`heap growth after warm-up: ${heapGrowth.toFixed(1)} MB`);
console.log(`fps min/avg: ${Math.min(...fpsNums) ?? '-'} / ${fpsAvg.toFixed(1)}`);
console.log(`max wave: ${maxWave} | restarts: ${restarts} | deaths: ${deaths}`);
console.log(`page errors: ${pageErrors.length === 0 ? 'none' : pageErrors.join(' | ')}`);

const ok =
  geoGrowth <= 2 &&
  progGrowth <= 1 &&
  heapGrowth <= 80 &&
  fpsAvg >= 50 &&
  pageErrors.length === 0;
console.log(ok ? 'SOAK_OK' : 'SOAK_FAIL');
cdp.close();
process.exit(ok ? 0 : 1);
