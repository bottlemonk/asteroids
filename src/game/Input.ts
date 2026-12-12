/**
 * Input intent layer: keyboard events are translated into a persistent
 * intent object that physics reads. Game logic never touches DOM events,
 * which keeps input swappable (touch/gamepad later) and testable.
 *
 * Menu actions (start/restart) are additionally edge-triggered via
 * `consumeStart()` so holding Space from gameplay can't instantly skip a
 * title or game-over screen.
 */
export interface InputIntent {
  rotateLeft: boolean;
  rotateRight: boolean;
  thrust: boolean;
  /** Reserved for M2 (firing). Bound now so keymaps don't churn. */
  fire: boolean;
  /** Held state of the menu/start key (Edge semantics via consumeStart). */
  start: boolean;
}

type IntentKey = keyof InputIntent;

const KEY_ACTIONS: ReadonlyMap<string, readonly IntentKey[]> = new Map([
  ['ArrowLeft', ['rotateLeft']],
  ['KeyA', ['rotateLeft']],
  ['ArrowRight', ['rotateRight']],
  ['KeyD', ['rotateRight']],
  ['ArrowUp', ['thrust']],
  ['KeyW', ['thrust']],
  ['Space', ['fire', 'start']],
  ['Enter', ['start']],
]);

/** Edge-triggered UI toggles (not persistent intent). */
const EDGE_ACTIONS = new Map([['KeyV', 'wireframe']]);

export class KeyboardInput {
  readonly intent: InputIntent = {
    rotateLeft: false,
    rotateRight: false,
    thrust: false,
    fire: false,
    start: false,
  };

  private startPressed = false;
  private wireframePressed = false;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    // Releasing everything on blur prevents "stuck key" drift after tab switches.
    window.addEventListener('blur', this.releaseAll);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseAll);
  }

  /** True once per start-key press; clears the pending edge. */
  consumeStart(): boolean {
    const pressed = this.startPressed;
    this.startPressed = false;
    return pressed;
  }

  /**
   * Drop any pending start edge. Called every frame while playing so a fire
   * tap can't go stale and instantly skip the next game-over screen.
   */
  discardStart(): void {
    this.startPressed = false;
  }

  /** True once per wireframe-toggle press (V); clears the pending edge. */
  consumeWireframeToggle(): boolean {
    const pressed = this.wireframePressed;
    this.wireframePressed = false;
    return pressed;
  }

  /**
   * Override the gameplay intent directly (dev/test hook — the bot playtester
   * uses this instead of synthesizing key events). `start` is untouched.
   */
  setIntent(intent: {
    rotateLeft: boolean;
    rotateRight: boolean;
    thrust: boolean;
    fire: boolean;
  }): void {
    this.intent.rotateLeft = intent.rotateLeft;
    this.intent.rotateRight = intent.rotateRight;
    this.intent.thrust = intent.thrust;
    this.intent.fire = intent.fire;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    // A fullscreen keyboard-driven game consumes every key. preventDefault
    // stops page scroll, and — importantly — stops the browser from retaining
    // "unhandled" keys, which was observed to stall frame production in
    // headless Chrome (CI runs).
    e.preventDefault();

    const edge = EDGE_ACTIONS.get(e.code);
    if (edge === 'wireframe') this.wireframePressed = true;

    const actions = KEY_ACTIONS.get(e.code);
    if (!actions) return;
    for (const action of actions) {
      this.intent[action] = true;
      if (action === 'start') this.startPressed = true;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const actions = KEY_ACTIONS.get(e.code);
    if (!actions) return;
    for (const action of actions) {
      this.intent[action] = false;
    }
  };

  private readonly releaseAll = (): void => {
    for (const key of Object.keys(this.intent) as IntentKey[]) {
      this.intent[key] = false;
    }
  };
}