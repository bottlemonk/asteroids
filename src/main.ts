import { Game } from './game/Game';
import { FixedLoop } from './game/Loop';
import { SceneRig } from './render/Scene';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const fpsBadge = document.querySelector<HTMLElement>('#fps');
if (!canvas || !fpsBadge) {
  throw new Error('Missing #game canvas or #fps element');
}

const rig = new SceneRig(canvas);
const game = new Game(rig);
window.addEventListener('resize', () => rig.resize());

/** Dev-only test hooks used by scripts/verify-*.mjs (absent in prod builds). */
interface AsteroidsDebug {
  getState(): {
    phase: 'title' | 'playing' | 'gameover';
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    speed: number;
    lives: number;
    wave: number;
    score: number;
    highScore: number;
    dead: boolean;
    invuln: boolean;
    flame: boolean;
    wireframe: boolean;
    shake: number;
    bullets: { alive: number; fired: number };
    asteroids: { large: number; medium: number; small: number };
  };
  placeShip(x: number, y: number, angle?: number, vx?: number, vy?: number): void;
  spawnField(count: number, size?: 'large' | 'medium' | 'small'): void;
  spawnAsteroid(x: number, y: number, size: 'large' | 'medium' | 'small', vx?: number, vy?: number): void;
  clearAsteroids(): void;
  setIntent(intent: {
    rotateLeft: boolean;
    rotateRight: boolean;
    thrust: boolean;
    fire: boolean;
  }): void;
  getAsteroids(): { x: number; y: number; size: 'large' | 'medium' | 'small' }[];
  audioState(): { supported: boolean; state: string };
  renderInfo(): {
    calls: number;
    triangles: number;
    points: number;
    lines: number;
    geometries: number;
    programs: number;
  };
}

declare global {
  interface Window {
    __asteroidsDebug?: AsteroidsDebug;
  }
}

if (import.meta.env.DEV) {
  window.__asteroidsDebug = {
    getState: () => game.getState(),
    placeShip: (x, y, angle = 0, vx = 0, vy = 0) => game.placeShip(x, y, angle, vx, vy),
    spawnField: (count, size = 'large') => game.spawnField(count, size),
    spawnAsteroid: (x, y, size, vx = 0, vy = 0) => game.spawnAsteroid(x, y, size, vx, vy),
    clearAsteroids: () => game.clearAsteroids(),
    setIntent: (intent) => game.setIntent(intent),
    getAsteroids: () => game.getAsteroids(),
    audioState: () => game.sfx.getState(),
    renderInfo: () => game.renderInfo(),
  };
}

// Browsers require a user gesture before audio can play; unlock on any key.
window.addEventListener('keydown', () => game.sfx.unlock());

const loop = new FixedLoop(
  1 / 60,
  (dt) => game.update(dt),
  () => game.render(),
  ({ fps, msPerFrame }) => {
    fpsBadge.textContent = `${fps.toFixed(0)} fps · ${msPerFrame.toFixed(2)} ms/frame`;
  },
);
loop.start();