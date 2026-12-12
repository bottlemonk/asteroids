/**
 * M1 smoke test: drives the ship in headless Chrome via CDP key events and
 * asserts Newtonian feel — thrust accelerates, release keeps drifting while
 * damping bleeds speed, rotation changes heading, and the ship wraps across
 * the right edge. Also captures a screenshot and fails on page errors.
 *
 * Usage: node scripts/verify-m1.mjs [url] [screenshotPath]
 * Requires the Vite dev server running (import.meta.env.DEV exposes hooks).
 */
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const shotPath = process.argv[3] ?? 'm1-screenshot.png';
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

// --- Connect to the page target -------------------------------------------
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

// --- Checks ----------------------------------------------------------------
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

await send('Runtime.enable');
await sleep(1200); // let the page boot and the loop settle

check('debug hooks exposed', (await evaluate('typeof window.__asteroidsDebug?.getState === "function"')) === true);
const state = () => evaluate('window.__asteroidsDebug.getState()');

// 1. Thrust: hold ArrowUp (angle 0 → thrust along +Y).
const before = await state();
await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
await sleep(700);
const thrusting = await state();
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);
check(
  'thrust accelerates along heading',
  thrusting.speed > 150 && thrusting.vy > 50 && thrusting.y > before.y + 20,
  `speed=${thrusting.speed.toFixed(1)} vy=${thrusting.vy.toFixed(1)}`,
);

// 2. After release: still drifting, but slower (damping), never an instant stop.
await sleep(400);
const drifted = await state();
check('drift retained after release', drifted.speed > 20, `speed=${drifted.speed.toFixed(1)}`);
check('damping bleeds speed over time', drifted.speed < thrusting.speed, `${thrusting.speed.toFixed(1)} → ${drifted.speed.toFixed(1)}`);

// 3. Rotation: ArrowLeft turns counter-clockwise (angle increases).
const angleBefore = (await state()).angle;
await key('keyDown', 'ArrowLeft', 'ArrowLeft', 37);
await sleep(400);
await key('keyUp', 'ArrowLeft', 'ArrowLeft', 37);
const angleAfter = (await state()).angle;
check('rotate-left changes heading CCW', angleAfter > angleBefore + 0.5, `Δangle=${(angleAfter - angleBefore).toFixed(2)} rad`);

// 4. Wrap: pose near the right edge flying +X; it must re-enter at the left.
await evaluate('window.__asteroidsDebug.placeShip(970, 0, -Math.PI / 2, 300, 0)');
let wrapped = null;
for (let i = 0; i < 25; i++) {
  await sleep(100);
  const s = await state();
  if (s.x < -500) { wrapped = s; break; }
}
check('screen wrap across right edge', wrapped !== null, wrapped ? `x=${wrapped.x.toFixed(0)}` : 'never re-entered from left');

// 5. Screenshot of the ship in flight.
await evaluate('window.__asteroidsDebug.placeShip(-300, -200, 0.9, 260, 320)');
await sleep(500);
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
check('screenshot captured', true, shotPath);

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

const failed = results.filter((r) => !r).length;
console.log(failed === 0 ? 'VERIFY_OK' : `VERIFY_FAILED (${failed} checks)`);
ws.close();
chrome.kill();
process.exit(failed === 0 ? 0 : 1);