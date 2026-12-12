import { GAME, HIGH_SCORE_KEY } from '../config';

function loadHighScore(): number {
  try {
    const value = Number(localStorage.getItem(HIGH_SCORE_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0; // storage unavailable (private mode etc.) — play without it
  }
}

/**
 * Score, extra-life progression, and persistent high score.
 * `add()` returns how many extra lives the award just earned.
 */
export class ScoreSystem {
  score = 0;
  highScore = loadHighScore();

  private nextExtraLife = GAME.extraLifeScore;

  add(points: number): number {
    this.score += points;
    let extraLives = 0;
    while (this.score >= this.nextExtraLife) {
      this.nextExtraLife += GAME.extraLifeScore;
      extraLives += 1;
    }
    if (this.score > this.highScore) this.highScore = this.score;
    return extraLives;
  }

  reset(): void {
    this.score = 0;
    this.nextExtraLife = GAME.extraLifeScore;
  }

  persistHighScore(): void {
    try {
      localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
    } catch {
      // Non-fatal: high score just won't survive a reload.
    }
  }
}