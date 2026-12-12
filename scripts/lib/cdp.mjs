/**
 * Shared headless-Chrome + CDP helper for the verify/playtest scripts.
 * Launches Chrome against the dev server, connects over the DevTools
 * protocol, and exposes evaluate/key/screenshot plus collected page errors.
 */
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchHeadless(url, { port = 9222 } = {}) {
  const chromeBin =
    process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  // Keep the profile OUT of the workspace: Vite watches the project root, and
  // Chrome writing profile files in-tree would trigger page reloads mid-test.
  const profileDir = join(tmpdir(), 'asteroids-chrome-profile');

  rmSync(profileDir, { recursive: true, force: true });
  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--enable-unsafe-swiftshader',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${port}`,
    '--user-data-dir=' + profileDir,
    '--window-size=1280,800',
    url,
  ], { stdio: 'ignore' });

  let wsUrl;
  for (let i = 0; i < 40 && !wsUrl; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = targets.find((t) => t.type === 'page' && t.url.startsWith('http'));
      if (page) wsUrl = page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    if (!wsUrl) await sleep(500);
  }
  if (!wsUrl) {
    chrome.kill();
    throw new Error('could not connect to headless Chrome');
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('ws connect failed'));
  });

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

  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = nextId++;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Runtime.enable');

  return {
    send,
    pageErrors,
    evaluate: async (expression) =>
      (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value,
    key: (type, k, code, vk) =>
      send('Input.dispatchKeyEvent', {
        type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
      }),
    screenshot: async (path) => {
      const img = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(path, Buffer.from(img.data, 'base64'));
    },
    close: () => {
      try { ws.close(); } catch { /* already gone */ }
      chrome.kill();
    },
  };
}