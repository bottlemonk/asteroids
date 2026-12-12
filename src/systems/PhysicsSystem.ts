/** Structural 2D vector — satisfied by plain objects and THREE.Vector2. */
export interface Vec2Like {
  x: number;
  y: number;
}

export interface WorldLike {
  readonly width: number;
  readonly height: number;
}

export const PhysicsSystem = {
  /**
   * Torus wrap: leaving one edge of the playfield re-enters at the opposite
   * edge. Single-step correction is enough because per-frame travel
   * (maxSpeed * dt ≈ 8u) is far smaller than the world.
   */
  wrap(position: Vec2Like, world: WorldLike): void {
    const hw = world.width / 2;
    const hh = world.height / 2;
    if (position.x > hw) position.x -= world.width;
    else if (position.x < -hw) position.x += world.width;
    if (position.y > hh) position.y -= world.height;
    else if (position.y < -hh) position.y += world.height;
  },
};