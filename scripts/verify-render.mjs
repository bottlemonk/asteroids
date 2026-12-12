/**
 * M0 smoke test: opens the dev server in headless Chrome (real wall-clock
 * time, not virtual time), waits, then reads back the FPS badge text and the
 * WebGL renderer string via CDP. Exits 0 and prints results on success.
 *
 * Usage: CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
 *        node scripts/verify-render.mjs [url] [waitMs]
 */
import { spawn } from 'node:child_process';

const url = process.argv[2] ?? 'http://localhost:5173/';
const waitMs = Number(process.argv[3] ?? 2500);
const chromeBin = process.env.CHROME_BIN;
if (!chromeBin) {
  console.error('Set CHROME_BIN to a Chrome/Chromium executable path.');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(chromeBin, [
  '--headless=new',
  '--enable-unsafe-swiftshader',
  '--no-first-run',
  '--no-default-browser-check',
  '--remote-debugging-port=9222',
  '--user-data-dir=' + process.cwd() + '/.chrome-tmp',
  '--window-size=1280,800',
  url,
], { stdio: 'ignore' });

process.on('exit', () => chrome.kill());

async function findPageTarget() {
  // Poll Chrome's DevTools HTTP endpoint until the page target is up.
  for (let i = 0; i < 40; i++) {
    for (const port of [9222]) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json`);
        const targets = await res.json();
        const page = targets.find((t) => t.type === 'page' && t.url.startsWith('http'));
        if (page) return { port, wsUrl: page.webSocketDebuggerUrl };
      } catch { /* not up yet */ }
    }
    await sleep(500);
  }
  throw new Error('Timed out waiting for a headless page target.');
}

const { wsUrl } = await findPageTarget();
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws connect failed')); });

let nextId = 1;
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = nextId++;
    const handler = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== id) return;
      ws.removeEventListener('message', handler);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await sleep(waitMs);

const fpsText = await send('Runtime.evaluate', {
  expression: 'document.getElementById("fps")?.textContent ?? "(missing)"',
  returnByValue: true,
});
const webgl = await send('Runtime.evaluate', {
  expression: `(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') || c.getContext('webgl');
    if (!g) return 'NO WEBGL';
    const d = g.getExtension('WEBGL_debug_renderer_info');
    return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'webgl ok';
  })()`,
  returnByValue: true,
});

console.log('FPS badge:', JSON.stringify(fpsText.result.value));
console.log('WebGL renderer:', JSON.stringify(webgl.result.value));

ws.close();
chrome.kill();

const badge = String(fpsText.result.value ?? '');
if (!/\d+\s*fps/.test(badge)) {
  console.error('FAIL: FPS badge did not report a frame rate.');
  process.exit(1);
}
console.log('VERIFY_OK');
process.exit(0);