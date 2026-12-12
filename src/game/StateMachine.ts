/**
 * Game phases (PLAN §2): title → playing → game over → restart.
 * Deliberately tiny — transitions carry their side effects in Game, which
 * keeps the state machine honest about what it actually owns: the phase.
 */
export type GamePhase = 'title' | 'playing' | 'gameover';

export class StateMachine {
  private current: GamePhase = 'title';

  get phase(): GamePhase {
    return this.current;
  }

  set(phase: GamePhase): void {
    this.current = phase;
  }
}