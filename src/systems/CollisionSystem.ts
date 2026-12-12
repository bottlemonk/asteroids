import type { Bullet } from '../entities/Bullet';
import type { Asteroid } from '../entities/Asteroid';
import type { Vec2Like, WorldLike } from './PhysicsSystem';

export interface Hit {
  bullet: Bullet;
  asteroid: Asteroid;
}

export const CollisionSystem = {
  /**
   * Bullet–asteroid pairs in wrapped (toroidal) space: deltas are taken the
   * short way around the seam, so shots and asteroids crossing an edge still
   * collide correctly. Counts are tiny (≤8 bullets × ≤~30 asteroids), so the
   * O(n·m) sweep is fine; a spatial hash is only worth it if that changes.
   */
  bulletAsteroid(
    bullets: Iterable<Bullet>,
    asteroids: Iterable<Asteroid>,
    world: WorldLike,
  ): Hit[] {
    const hits: Hit[] = [];
    const hw = world.width / 2;
    const hh = world.height / 2;

    for (const bullet of bullets) {
      if (!bullet.alive) continue;
      for (const asteroid of asteroids) {
        if (!asteroid.alive) continue;

        let dx = bullet.position.x - asteroid.position.x;
        let dy = bullet.position.y - asteroid.position.y;
        if (dx > hw) dx -= world.width;
        else if (dx < -hw) dx += world.width;
        if (dy > hh) dy -= world.height;
        else if (dy < -hh) dy += world.height;

        const rr = bullet.radius + asteroid.radius;
        if (dx * dx + dy * dy <= rr * rr) {
          hits.push({ bullet, asteroid });
        }
      }
    }
    return hits;
  },

  /**
   * First asteroid overlapping the ship (wrapped space). Returns null when
   * clear. The ship is treated structurally so any body with a position and
   * radius works.
   */
  shipAsteroid(
    ship: { position: Vec2Like; radius: number },
    asteroids: Iterable<Asteroid>,
    world: WorldLike,
  ): Asteroid | null {
    const hw = world.width / 2;
    const hh = world.height / 2;

    for (const asteroid of asteroids) {
      if (!asteroid.alive) continue;

      let dx = ship.position.x - asteroid.position.x;
      let dy = ship.position.y - asteroid.position.y;
      if (dx > hw) dx -= world.width;
      else if (dx < -hw) dx += world.width;
      if (dy > hh) dy -= world.height;
      else if (dy < -hh) dy += world.height;

      const rr = ship.radius + asteroid.radius;
      if (dx * dx + dy * dy <= rr * rr) return asteroid;
    }
    return null;
  },
};