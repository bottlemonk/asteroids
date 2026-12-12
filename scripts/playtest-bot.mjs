/**
 * Bot playtester for the M4 tuning pass: a stationary turret that rotates
 * toward the nearest asteroid and fires. It can't dodge, so it eventually
 * dies — the point is to measure whether waves are clearable at a reasonable
 * pace and how the difficulty curve behaves, not to win.
 *
 * Reports per-run: wave reached, score, deaths, duration, and wave-clear
 * times. Usage: node scripts/playtest-bot.mjs [url] [totalSeconds]
 */
import { launchHeadless, sleep } from './lib/cdp.mjs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const totalSeconds = Number(process.argv[3] ?? 75);

const cdp = await launchHeadless(url);
process.on('exit', () => cdp.close());

const { evaluate, key, pageErrors } = cdp;

const snapshot = () =>
  evaluate(`(() => {
    const d = window.__asteroidsDebug;
    return { s: d.getState(), rocks: d.getAsteroids() };
  })()`);

const normalizeAngle = (a) => {
  const TAU = Math.PI * 2;
  let d = a % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

await sleep(1200);
await key('keyDown', ' ', 'Space', 32);
await sleep(60);
await key('keyUp', ' ', 'Space', 32);
await sleep(300);

const t0 = Date.now();
let run = 1;
let runStart = t0;
let runScore = 0;
let runDeaths = 0;
let lastLives = 3;
let lastWave = 0;
let lastWaveAt = t0;
const waveClearTimes = [];
let maxWave = 0;

while ((Date.now() - t0) / 1000 < totalSeconds) {
  const { s, rocks } = await snapshot();

  if (s.phase === 'title') {
    await key('keyDown', ' ', 'Space', 32);
    await sleep(60);
    await key('keyUp', ' ', 'Space', 32);
    await sleep(300);
    continue;
  }

  if (s.phase === 'gameover') {
    const dur = ((Date.now() - runStart) / 1000).toFixed(1);
    console.log(
      `run ${run}: wave ${maxWave} · score ${runScore} · deaths ${runDeaths} · ${dur}s`,
    );
    await key('keyDown', ' ', 'Space', 32);
    await sleep(60);
    await key('keyUp', ' ', 'Space', 32);
    await sleep(400);
    run += 1;
    runStart = Date.now();
    runScore = 0;
    runDeaths = 0;
    lastLives = 3;
    lastWave = 0;
    lastWaveAt = Date.now();
    maxWave = 0;
    continue;
  }

  // --- Playing: track stats, aim, fire ---
  if (s.lives < lastLives) runDeaths += lastLives - s.lives;
  lastLives = s.lives;
  runScore = s.score;
  if (s.wave > lastWave) {
    lastWave = s.wave;
    maxWave = Math.max(maxWave, s.wave);
    if (lastWave > 1) waveClearTimes.push(((Date.now() - lastWaveAt) / 1000).toFixed(1));
    lastWaveAt = Date.now();
  }

  let intent = { rotateLeft: false, rotateRight: false, thrust: false, fire: false };
  if (rocks.length > 0 && !s.dead) {
    let best = null;
    let bestD = Infinity;
    for (const r of rocks) {
      const dx = r.x - s.x;
      const dy = r.y - s.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    const dx = best.x - s.x;
    const dy = best.y - s.y;
    const target = Math.atan2(-dx, dy); // heading = (-sin a, cos a)
    const delta = normalizeAngle(target - s.angle);
    intent.rotateLeft = delta > 0.12;
    intent.rotateRight = delta < -0.12;
    intent.fire = Math.abs(delta) < 0.35;
  }
  await evaluate(`window.__asteroidsDebug.setIntent(${JSON.stringify(intent)})`);
  await sleep(120);
}

const dur = ((Date.now() - runStart) / 1000).toFixed(1);
console.log(
  `run ${run} (ongoing): wave ${maxWave} · score ${runScore} · deaths ${runDeaths} · ${dur}s so far`,
);
console.log('wave-clear times (s):', waveClearTimes.join(', ') || 'none');
if (pageErrors.length > 0) console.log('page errors:', pageErrors.join(' | '));
cdp.close();
process.exit(pageErrors.length === 0 ? 0 : 1);