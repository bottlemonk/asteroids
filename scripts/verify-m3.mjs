/**
 * M3 smoke test: the full player journey — title screen, start, wave
 * progression (N+2 asteroids, field-clear gating), scoring, the ship-death
 * cascade (lives → respawn invulnerability → game over), high-score
 * persistence, and restart. Captures a screenshot; fails on page errors.
 *
 * Usage: node scripts/verify-m3.mjs [url] [screenshotPath]
 */
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const shotPath = process.argv[3] ?? 'm3-screenshot.png';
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
const tapSpace = async () => {
  await key('keyDown', ' ', 'Space', 32);
  await sleep(60);
  await key('keyUp', ' ', 'Space', 32);
};
const state = () => evaluate('window.__asteroidsDebug.getState()');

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

/** Wait until the ship is controllable again (not dead, not invulnerable). */
async function waitShipReady(timeoutMs = 9000) {
  return pollUntil((s) => !s.dead && !s.invuln && s.phase === 'playing', timeoutMs);
}

await send('Runtime.enable');
await sleep(1500);

// 1. Title screen.
const title = await state();
check('boots into title phase', title.phase === 'title', `phase=${title.phase}`);
check(
  'title message shown',
  (await evaluate('document.getElementById("message-title").textContent')) === 'ASTEROIDS' &&
    !(await evaluate('document.getElementById("message").classList.contains("hidden")')),
);
check('attract field drifting', title.asteroids.large >= 4, `large=${title.asteroids.large}`);

// 2. Start game with Space.
await tapSpace();
const started = await pollUntil((s) => s.phase === 'playing', 1500);
check('Space starts the game', started?.phase === 'playing');
check(
  'wave 1 spawns N+2 = 3 large',
  started.wave === 1 && started.asteroids.large === 3,
  `wave=${started.wave} large=${started.asteroids.large}`,
);
check('3 lives, score 0, ship centered', started.lives === 3 && started.score === 0 && started.x === 0 && started.y === 0);
check(
  'HUD visible, message hidden',
  !(await evaluate('document.getElementById("hud").classList.contains("hidden")')) &&
    (await evaluate('document.getElementById("message").classList.contains("hidden")')),
);

// 3. Wave advance: clearing the field queues the next wave (2 s delay).
await evaluate('window.__asteroidsDebug.clearAsteroids()');
const wave2 = await pollUntil((s) => s.wave === 2 && s.asteroids.large === 4, 5000);
check(
  'cleared field advances to wave 2 (4 large)',
  wave2?.wave === 2 && wave2.asteroids.large === 4,
  `wave=${wave2?.wave} large=${wave2?.asteroids.large}`,
);

// 4. Scoring: shoot a stationary large; any hit is worth >= 20.
await waitShipReady();
await evaluate('window.__asteroidsDebug.spawnAsteroid(0, 300, "large", 0, 0)');
await evaluate('window.__asteroidsDebug.placeShip(0, 0, 0)');
await tapSpace();
const scored = await pollUntil((s) => s.score >= 20, 3000);
check('asteroid hit scores points', (scored?.score ?? 0) >= 20, `score=${scored?.score}`);

// 5. Death cascade: drop a rock on the ship, then let it bleed all lives.
await waitShipReady();
await evaluate('window.__asteroidsDebug.spawnAsteroid(0, 0, "large", 0, 0)');
const firstDeath = await pollUntil((s) => s.lives === 2, 2000);
check('ship-asteroid collision costs a life', firstDeath?.lives === 2, `lives=${firstDeath?.lives}`);

const secondDeath = await pollUntil((s) => s.lives <= 1, 9000);
check(
  'respawns, then dies again (lives bleed)',
  (secondDeath?.lives ?? 9) <= 1,
  `lives=${secondDeath?.lives}`,
);

const over = await pollUntil((s) => s.phase === 'gameover', 12000);
check('lives exhausted → game over', over?.phase === 'gameover', `phase=${over?.phase}`);
check(
  'game over message shown',
  (await evaluate('document.getElementById("message-title").textContent')) === 'GAME OVER',
);

// 6. High score persisted to localStorage.
const persisted = await evaluate('localStorage.getItem("asteroids.highScore")');
const finalState = await state();
check(
  'high score persisted',
  persisted !== null && Number(persisted) === finalState.highScore && finalState.highScore >= 20,
  `stored=${persisted} high=${finalState.highScore}`,
);

// 7. Restart from game over.
await tapSpace();
const restarted = await pollUntil((s) => s.phase === 'playing', 1500);
check(
  'Space restarts a fresh game',
  restarted?.phase === 'playing' && restarted.wave === 1 && restarted.lives === 3 && restarted.score === 0,
  `wave=${restarted?.wave} lives=${restarted?.lives} score=${restarted?.score}`,
);

// 8. Screenshot mid-play.
await evaluate('window.__asteroidsDebug.placeShip(-250, -150, 0.8, 220, 300)');
await sleep(500);
const shotImg = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(shotPath, Buffer.from(shotImg.data, 'base64'));
check('screenshot captured', true, shotPath);

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

const failed = results.filter((r) => !r).length;
console.log(failed === 0 ? 'VERIFY_OK' : `VERIFY_FAILED (${failed} checks)`);
ws.close();
chrome.kill();
process.exit(failed === 0 ? 0 : 1);