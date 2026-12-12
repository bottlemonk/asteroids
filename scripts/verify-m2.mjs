/**
 * M2 smoke test: bullets fire/expire/respect the alive cap, asteroids split
 * per size rules (large→2 medium→2 small→gone), and bullet–asteroid
 * collisions work across the screen seam. Captures a screenshot and fails on
 * page errors.
 *
 * Usage: node scripts/verify-m2.mjs [url] [screenshotPath]
 */
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const shotPath = process.argv[3] ?? 'm2-screenshot.png';
const chromeBin =
  process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profileDir = process.cwd() + '/.chrome-tmp';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

rmSync(profileDir, { recursive: true, force: true });
const chrome = spawn(chromeBin, [
  '--headless=new',
  '--enable-unsafe-swiftshader',
  '--no-first-run',
  '--no-default-browser-check',
  '--remote-debugging-port=9222',
  '--user-data-dir=' + profileDir,
  '--window-size=1280,800',
  url,
], { stdio: 'ignore' });
process.on('exit', () => chrome.kill());

// --- Connect ---------------------------------------------------------------
let wsUrl;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try {
    const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
    const page = targets.find((t) => t.type === 'page' && t.url.startsWith('http'));
    if (page) wsUrl = page.webSocketDebuggerUrl;
  } catch { /* not up yet */ }
  if (!wsUrl) await sleep(500);
}
if (!wsUrl) { console.error('FAIL: could not connect to headless Chrome'); process.exit(1); }

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws failed')); });

const pageErrors = [];
const pending = new Map();
let nextId = 1;
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id !== undefined && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(JSON.stringify(msg.error)));
    else res(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    pageErrors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text ?? 'exception');
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    pageErrors.push((msg.params.args ?? []).map((a) => a.value ?? a.description).join(' '));
  }
});
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = nextId++;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
const key = (type, k, code, vk) =>
  send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
const state = () => evaluate('window.__asteroidsDebug.getState()');

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

/** Poll until predicate holds or timeout; returns last state. */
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

await send('Runtime.enable');
await sleep(1500); // boot + initial field

check(
  'debug hooks exposed',
  (await evaluate('typeof window.__asteroidsDebug?.getState === "function"')) === true,
);

// 1. Initial field spawned automatically.
const boot = await state();
check('initial asteroid field spawned', boot.asteroids.large >= 4, `large=${boot.asteroids.large}`);

// 2. Field reset clears everything.
await evaluate('window.__asteroidsDebug.clearAsteroids()');
await sleep(150);
const cleared = await state();
check(
  'clearAsteroids empties field',
  cleared.asteroids.large + cleared.asteroids.medium + cleared.asteroids.small === 0 &&
    cleared.bullets.alive === 0,
);

// 3. Single shot: bullet appears, then expires after its lifetime.
await evaluate('window.__asteroidsDebug.placeShip(0, 0, 0)');
await key('keyDown', ' ', 'Space', 32);
await sleep(60);
await key('keyUp', ' ', 'Space', 32);
const shot = await pollUntil((s) => s.bullets.alive >= 1, 800);
check('bullet fires', shot.bullets.alive >= 1, `alive=${shot.bullets.alive}`);
const expired = await pollUntil((s) => s.bullets.alive === 0, 2000);
check('bullet expires after lifetime', expired.bullets.alive === 0);

// 4. Alive cap: hammer fire for 1.3 s, never exceed 4 alive.
let maxAlive = 0;
await key('keyDown', ' ', 'Space', 32);
const holdEnd = Date.now() + 1300;
while (Date.now() < holdEnd) {
  const s = await state();
  maxAlive = Math.max(maxAlive, s.bullets.alive);
  await sleep(100);
}
await key('keyUp', ' ', 'Space', 32);
const drained = await pollUntil((s) => s.bullets.alive === 0, 2000);
check('alive cap respected (≤4)', maxAlive <= 4 && maxAlive >= 2, `maxAlive=${maxAlive}`);
check('field drains after release', drained.bullets.alive === 0);

/** Fire one stationary asteroid at (0,300) from a ship at origin facing up. */
async function shootStationary(size) {
  await evaluate('window.__asteroidsDebug.clearAsteroids()');
  await evaluate(`window.__asteroidsDebug.spawnAsteroid(0, 300, '${size}', 0, 0)`);
  await evaluate('window.__asteroidsDebug.placeShip(0, 0, 0)');
  await key('keyDown', ' ', 'Space', 32);
  await sleep(60);
  await key('keyUp', ' ', 'Space', 32);
}

// 5. Large splits into 2 medium.
await shootStationary('large');
const afterLarge = await pollUntil(
  (s) => s.asteroids.large === 0 && s.asteroids.medium >= 2,
  3000,
);
check(
  'large splits into 2 medium',
  afterLarge.asteroids.large === 0 && afterLarge.asteroids.medium >= 2,
  `large=${afterLarge.asteroids.large} medium=${afterLarge.asteroids.medium}`,
);

// 6. Medium splits into 2 small.
await shootStationary('medium');
const afterMedium = await pollUntil(
  (s) => s.asteroids.medium === 0 && s.asteroids.small >= 2,
  3000,
);
check(
  'medium splits into 2 small',
  afterMedium.asteroids.medium === 0 && afterMedium.asteroids.small >= 2,
  `medium=${afterMedium.asteroids.medium} small=${afterMedium.asteroids.small}`,
);

// 7. Small is destroyed outright.
await shootStationary('small');
const afterSmall = await pollUntil(
  (s) => s.asteroids.small === 0 && s.asteroids.large + s.asteroids.medium === 0,
  3000,
);
check(
  'small destroyed (no children)',
  afterSmall.asteroids.small === 0 &&
    afterSmall.asteroids.large === 0 &&
    afterSmall.asteroids.medium === 0,
);

// 8. Seam collision: ship at right edge firing +X, asteroid just past the seam.
await evaluate('window.__asteroidsDebug.clearAsteroids()');
await evaluate('window.__asteroidsDebug.spawnAsteroid(-970, 0, "large", 0, 0)');
await evaluate('window.__asteroidsDebug.placeShip(980, 0, -Math.PI / 2, 0, 0)');
await key('keyDown', ' ', 'Space', 32);
await sleep(60);
await key('keyUp', ' ', 'Space', 32);
const seam = await pollUntil(
  (s) => s.asteroids.large === 0 && s.asteroids.medium >= 2,
  3000,
);
check(
  'collision across screen seam',
  seam.asteroids.large === 0 && seam.asteroids.medium >= 2,
  `large=${seam.asteroids.large} medium=${seam.asteroids.medium}`,
);

// 9. Screenshot of a populated field.
await evaluate('window.__asteroidsDebug.clearAsteroids()');
await evaluate('window.__asteroidsDebug.spawnField(6)');
await evaluate('window.__asteroidsDebug.placeShip(-300, -200, 0.9, 260, 320)');
await sleep(600);
const shotImg = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(shotPath, Buffer.from(shotImg.data, 'base64'));
check('screenshot captured', true, shotPath);

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

const failed = results.filter((r) => !r).length;
console.log(failed === 0 ? 'VERIFY_OK' : `VERIFY_FAILED (${failed} checks)`);
ws.close();
chrome.kill();
process.exit(failed === 0 ? 0 : 1);