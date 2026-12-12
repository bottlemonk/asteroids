/**
 * M5 production check: serves the BUILT bundle (vite preview) and verifies it
 * boots, starts a game, renders at ~60 FPS and logs no page errors. The dev
 * debug hooks are absent in production, so this drives real key events only.
 *
 * Usage: node scripts/verify-prod.mjs [url] [screenshotPath]
 */
import { launchHeadless, sleep } from './lib/cdp.mjs';

const url = process.argv[2] ?? 'http://localhost:4173/';
const shotPath = process.argv[3] ?? 'm5-prod-screenshot.png';

const cdp = await launchHeadless(url, { port: 9223 });
process.on('exit', () => cdp.close());
const { evaluate, key, pageErrors } = cdp;

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

await sleep(1800);

// Production build exposes no debug hooks (import.meta.env.DEV === false).
check(
  'debug hooks absent in production build',
  (await evaluate('typeof window.__asteroidsDebug')) === 'undefined',
);

// Start the game with a real key press and let it render.
await key('keyDown', ' ', 'Space', 32);
await sleep(60);
await key('keyUp', ' ', 'Space', 32);
await sleep(2500);

const badge = await evaluate('document.getElementById("fps")?.textContent ?? ""');
const fps = parseFloat(badge);
check('runs at ~60 FPS', !Number.isNaN(fps) && fps >= 55, `badge="${badge}"`);

const dom = await evaluate(`({
  canvas: !!document.getElementById('game'),
  hudVisible: !document.getElementById('hud').classList.contains('hidden'),
  messageHidden: document.getElementById('message').classList.contains('hidden'),
  width: innerWidth,
  height: innerHeight,
})`);
check(
  'game started and HUD active',
  dom.canvas && dom.hudVisible && dom.messageHidden,
  JSON.stringify(dom),
);

await cdp.screenshot(shotPath);
check('screenshot captured', true, shotPath);
check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

const failed = results.filter((r) => !r).length;
console.log(failed === 0 ? 'PROD_OK' : `PROD_FAILED (${failed} checks)`);
cdp.close();
process.exit(failed === 0 ? 0 : 1);
