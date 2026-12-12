/**
 * Fixed-timestep game loop with an accumulator.
 *
 * Logic advances in exact `fixedDt` steps regardless of the display refresh
 * rate; rendering happens once per animation frame. Frame time is clamped so
 * a suspended tab (or a long GC pause) cannot trigger a spiral of death.
 */
export interface LoopStats {
  /** Smoothed frames per second over the last stats window. */
  fps: number;
  /** Average milliseconds per rendered frame over the last stats window. */
  msPerFrame: number;
}

export class FixedLoop {
  /** Largest frame delta integrated (seconds). Clamps after tab sleep. */
  static readonly MAX_FRAME_TIME = 0.25;

  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private frameCount = 0;
  private statsTimer = 0;

  constructor(
    private readonly fixedDt: number,
    private readonly update: (dt: number) => void,
    private readonly render: () => void,
    private readonly onStats?: (stats: LoopStats) => void,
  ) {}

  start(): void {
    if (this.rafId !== 0) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private readonly tick = (now: number): void => {
    try {
      let frameTime = (now - this.lastTime) / 1000;
      this.lastTime = now;
      if (frameTime < 0) frameTime = 0;
      if (frameTime > FixedLoop.MAX_FRAME_TIME) frameTime = FixedLoop.MAX_FRAME_TIME;

      this.accumulator += frameTime;
      while (this.accumulator >= this.fixedDt) {
        this.update(this.fixedDt);
        this.accumulator -= this.fixedDt;
      }
      this.render();

      this.frameCount += 1;
      this.statsTimer += frameTime;
      if (this.statsTimer >= 0.5 && this.onStats) {
        this.onStats({
          fps: this.frameCount / this.statsTimer,
          msPerFrame: (this.statsTimer / this.frameCount) * 1000,
        });
        this.frameCount = 0;
        this.statsTimer = 0;
      }
    } catch (err) {
      // One bad frame must not kill the whole loop. Surface it loudly instead
      // of dying silently, reset the accumulator, and carry on.
      console.error('FixedLoop tick error:', err);
      this.accumulator = 0;
    } finally {
      // Always reschedule: the loop survives any single-frame failure.
      this.rafId = requestAnimationFrame(this.tick);
    }
  };
}