/**
 * M4 smoke test: thrust flame shows/hides, WebAudio unlocks after a gesture,
 * the V wireframe toggle flips, and ship death triggers camera shake.
 * Captures a screenshot; fails on page errors.
 *
 * Usage: node scripts/verify-m4.mjs [url] [screenshotPath]
 */
import { launchHeadless, sleep } from './lib/cdp.mjs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const shotPath = process.argv[3] ?? 'm4-screenshot.png';

const cdp = await launchHeadless(url);
process.on('exit', () => cdp.close());

const { evaluate, key, pageErrors } = cdp;
const state = () => evaluate('window.__asteroidsDebug.getState()');
const tapSpace = async () => {
  await key('keyDown', ' ', 'Space', 32);
  await sleep(60);
  await key('keyUp', ' ', 'Space', 32);
};
const pressV = async () => {
  await key('keyDown', 'v', 'KeyV', 86);
  await sleep(50);
  await key('keyUp', 'v', 'KeyV', 86);
};
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

async function pollUntil(predicate, timeoutMs, intervalMs = 100) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    await sleep(intervalMs);
    last = await state();
    if (predicate(last)) return last;
  }
  return last;
}

await sleep(1200);

// Start the game (also unlocks audio via the key gesture).
await tapSpace();
const started = await pollUntil((s) => s.phase === 'playing', 1500);
check('game starts', started?.phase === 'playing');

// 1. Thrust flame.
await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
await sleep(300);
const thrusting = await state();
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);
await sleep(250);
const coasting = await state();
check('thrust flame shows while thrusting', thrusting.flame === true);
check('thrust flame hides when released', coasting.flame === false);

// 2. Audio unlocked by the key gesture.
const audio = await evaluate('window.__asteroidsDebug.audioState()');
check(
  'WebAudio context created and running',
  audio.supported === true && audio.state === 'running',
  JSON.stringify(audio),
);

// 3. Wireframe toggle (V).
await pressV();
await sleep(150);
const wireOn = await state();
await pressV();
await sleep(150);
const wireOff = await state();
check('V toggles wireframe on/off', wireOn.wireframe === true && wireOff.wireframe === false);

// 4. Camera shake on ship death. Wait until the ship is vulnerable, then drop
// a stationary rock on it. Any death (ours or a drifting rock's) must shake.
await pollUntil((s) => !s.dead && !s.invuln && s.phase === 'playing', 12000);
await evaluate('window.__asteroidsDebug.placeShip(0, 0, 0)');
await evaluate('window.__asteroidsDebug.spawnAsteroid(0, 0, "large", 0, 0)');
const shook = await pollUntil((s) => s.shake > 0, 2500);
check('ship death triggers camera shake', (shook?.shake ?? 0) > 0, `shake=${shook?.shake?.toFixed(2)}`);

// 5. Screenshot: ship thrusting through a field (flame + stars + HUD).
await evaluate('window.__asteroidsDebug.clearAsteroids()');
await evaluate('window.__asteroidsDebug.spawnField(6)');
await evaluate('window.__asteroidsDebug.placeShip(-250, -150, 0.8, 220, 300)');
await evaluate(
  'window.__asteroidsDebug.setIntent({ rotateLeft: false, rotateRight: false, thrust: true, fire: false })',
);
await sleep(600);
await cdp.screenshot(shotPath);
await evaluate(
  'window.__asteroidsDebug.setIntent({ rotateLeft: false, rotateRight: false, thrust: false, fire: false })',
);
check('screenshot captured', true, shotPath);

// 6. Performance sanity (threejs-performance: renderer.info). A populated
// field must stay within sane draw-call / triangle / geometry budgets — this
// catches runaway geometry, leaked buffers, or disabled pooling/culling.
await sleep(200);
const info = await evaluate('window.__asteroidsDebug.renderInfo()');
check(
  'render stats within budget',
  info.calls > 0 && info.calls < 100 && info.triangles < 100000 && info.geometries < 200,
  JSON.stringify(info),
);

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

const failed = results.filter((r) => !r).length;
console.log(failed === 0 ? 'VERIFY_OK' : `VERIFY_FAILED (${failed} checks)`);
cdp.close();
process.exit(failed === 0 ? 0 : 1);