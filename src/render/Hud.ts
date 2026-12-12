/**
 * DOM-overlay HUD (PLAN §2): score, high score, wave, lives, and the
 * center message used by title/game-over screens. Kept out of the canvas so
 * text stays crisp at any DPI and costs nothing per frame unless updated.
 */
function must<T extends Element>(selector: string): T {
  const el = document.querySelector(selector);
  if (!el) throw new Error(`Missing HUD element ${selector}`);
  return el as T;
}

export class Hud {
  private readonly hud = must<HTMLElement>('#hud');
  private readonly scoreEl = must<HTMLElement>('#hud-score');
  private readonly highEl = must<HTMLElement>('#hud-high');
  private readonly waveEl = must<HTMLElement>('#hud-wave');
  private readonly livesEl = must<HTMLElement>('#hud-lives');
  private readonly message = must<HTMLElement>('#message');
  private readonly messageTitle = must<HTMLElement>('#message-title');
  private readonly messageSub = must<HTMLElement>('#message-sub');

  setScore(score: number): void {
    this.scoreEl.textContent = String(score);
  }

  setHighScore(highScore: number): void {
    this.highEl.textContent = `HIGH ${highScore}`;
  }

  setWave(wave: number): void {
    this.waveEl.textContent = `WAVE ${wave}`;
  }

  setLives(lives: number): void {
    const ships = Math.max(0, lives);
    this.livesEl.textContent = ships > 0 ? '▲'.repeat(ships) : '—';
  }

  setMessage(title: string, subtitle = ''): void {
    this.messageTitle.textContent = title;
    this.messageSub.textContent = subtitle;
    this.message.classList.remove('hidden');
  }

  clearMessage(): void {
    this.message.classList.add('hidden');
  }

  /** Show/hide the score bar + lives row (hidden on title/game-over). */
  setBarsVisible(visible: boolean): void {
    this.hud.classList.toggle('hidden', !visible);
    this.livesEl.classList.toggle('hidden', !visible);
  }
}