import { GAME } from '../config';

/**
 * Wave schedule and difficulty scaling (PLAN §2/§5):
 * wave N spawns N + 2 large asteroids; asteroid speed grows +5% per wave,
 * capped at +60%.
 */
export class WaveSystem {
  wave = 0;

  /** Advance to the next wave and return its number. */
  next(): number {
    this.wave += 1;
    return this.wave;
  }

  reset(): void {
    this.wave = 0;
  }

  asteroidCount(wave: number = this.wave): number {
    return wave + GAME.waveBaseCount;
  }

  speedMultiplier(wave: number = this.wave): number {
    return Math.min(1 + GAME.waveSpeedStep * (wave - 1), GAME.waveSpeedCap);
  }
}