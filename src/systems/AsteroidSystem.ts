import * as THREE from 'three';
import {
  ASTEROIDS,
  ASTEROID_CHILDREN,
  POOLS,
  type AsteroidSize,
} from '../config';
import { Asteroid } from '../entities/Asteroid';
import { buildAsteroidVariants, createAsteroidMaterial } from '../render/Factory';
import { pick, rand } from '../math/rand';
import { PhysicsSystem, type WorldLike } from './PhysicsSystem';

const tmpDir = new THREE.Vector2();

/**
 * Pooled asteroids: edge spawns with inward-biased velocities, spin, wrap,
 * and classic splitting (large → 2 medium → 2 small → gone). Geometry is a
 * shared pool; the jitter variant is swapped in on each spawn.
 */
export class AsteroidSystem {
  private readonly pool: Asteroid[] = [];
  private readonly variants = buildAsteroidVariants();
  private readonly material = createAsteroidMaterial();
  private readonly wireMaterial = new THREE.MeshBasicMaterial({
    color: 0xbfe9ff,
    wireframe: true,
  });
  private readonly active = new Set<Asteroid>();
  private readonly counts: Record<AsteroidSize, number> = { large: 0, medium: 0, small: 0 };
  /** Wave difficulty scaling applied to all random spawn speeds. */
  private speedMul = 1;
  private wireframeOn = false;

  constructor(
    scene: THREE.Scene,
    private readonly world: WorldLike,
  ) {
    for (let i = 0; i < POOLS.asteroids; i++) {
      const mesh = new THREE.Mesh(this.variants.large[0], this.material);
      mesh.visible = false;
      scene.add(mesh);
      this.pool.push(new Asteroid(mesh));
    }
  }

  /** Live asteroids (iteration without copying). */
  get activeAsteroids(): Iterable<Asteroid> {
    return this.active;
  }

  countOf(size: AsteroidSize): number {
    return this.counts[size];
  }

  /** Set the difficulty speed multiplier (WaveSystem, per wave). */
  setSpeedMultiplier(multiplier: number): void {
    this.speedMul = multiplier;
  }

  /** Retro vector look: swap every pooled rock to wireframe (and back). */
  setWireframe(on: boolean): void {
    this.wireframeOn = on;
    const material = on ? this.wireMaterial : this.material;
    for (const asteroid of this.pool) {
      asteroid.mesh.material = material;
    }
  }

  get totalActive(): number {
    return this.active.size;
  }

  /**
   * Spawn one asteroid. With explicit x/y it appears exactly there (used by
   * dev test hooks); otherwise it enters at a random edge point. Velocities
   * default to a random speed in the size class, biased toward the interior.
   */
  spawn(size: AsteroidSize, x?: number, y?: number, vx?: number, vy?: number): Asteroid | null {
    const asteroid = this.pool.find((a) => !a.alive);
    if (!asteroid) return null; // pool exhausted

    let px = x;
    let py = y;
    if (px === undefined || py === undefined) {
      const edge = this.edgePoint(tmpDir);
      px = edge.x;
      py = edge.y;
    }

    let cvx = vx;
    let cvy = vy;
    if (cvx === undefined || cvy === undefined) {
      const dir = this.inwardDirection(px, py, tmpDir);
      const speed = rand(ASTEROIDS[size].speedMin, ASTEROIDS[size].speedMax) * this.speedMul;
      cvx = dir.x * speed;
      cvy = dir.y * speed;
    }

    const spin = rand(ASTEROIDS.spinMin, ASTEROIDS.spinMax) * (Math.random() < 0.5 ? -1 : 1);
    asteroid.spawn(size, px, py, cvx, cvy, spin, pick(this.variants[size]));
    asteroid.mesh.material = this.wireframeOn ? this.wireMaterial : this.material;
    this.active.add(asteroid);
    this.counts[size] += 1;
    return asteroid;
  }

  /** Spawn `count` asteroids of one size at random edge points. */
  spawnField(count: number, size: AsteroidSize = 'large'): void {
    for (let i = 0; i < count; i++) this.spawn(size);
  }

  update(dt: number): void {
    for (const asteroid of this.active) {
      asteroid.update(dt);
      PhysicsSystem.wrap(asteroid.position, this.world);
    }
  }

  /**
   * Destroy an asteroid (bullet hit) and spawn its children. Idempotent —
   * a second hit in the same frame on an already-destroyed asteroid is a
   * no-op, which keeps multi-bullet seam hits safe.
   */
  hit(asteroid: Asteroid): void {
    if (!asteroid.alive) return;

    const { x, y } = asteroid.position;
    const parentVx = asteroid.velocity.x;
    const parentVy = asteroid.velocity.y;
    const parentSize = asteroid.size;

    asteroid.release();
    this.active.delete(asteroid);
    this.counts[parentSize] -= 1;

    const childSize = ASTEROID_CHILDREN[parentSize];
    if (!childSize) return; // small asteroids are simply destroyed

    for (let i = 0; i < 2; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed =
        rand(ASTEROIDS[childSize].speedMin, ASTEROIDS[childSize].speedMax) *
        0.6 *
        this.speedMul;
      this.spawn(
        childSize,
        x + Math.cos(angle) * 8,
        y + Math.sin(angle) * 8,
        parentVx * ASTEROIDS.splitInherit + Math.cos(angle) * speed,
        parentVy * ASTEROIDS.splitInherit + Math.sin(angle) * speed,
      );
    }
  }

  clear(): void {
    for (const asteroid of [...this.active]) {
      asteroid.release();
      this.active.delete(asteroid);
      this.counts[asteroid.size] -= 1;
    }
  }

  /** Random point on the playfield boundary. Writes into `out`, returns it. */
  private edgePoint(out: THREE.Vector2): THREE.Vector2 {
    const hw = this.world.width / 2;
    const hh = this.world.height / 2;
    switch (Math.floor(Math.random() * 4)) {
      case 0: return out.set(rand(-hw, hw), hh); // top
      case 1: return out.set(hw, rand(-hh, hh)); // right
      case 2: return out.set(rand(-hw, hw), -hh); // bottom
      default: return out.set(-hw, rand(-hh, hh)); // left
    }
  }

  /** Direction from the edge point toward the interior, spread ±~50°. */
  private inwardDirection(x: number, y: number, out: THREE.Vector2): THREE.Vector2 {
    out.set(-x, -y);
    if (out.lengthSq() === 0) out.set(0, -1);
    out.normalize();
    const spread = rand(-0.9, 0.9);
    const cos = Math.cos(spread);
    const sin = Math.sin(spread);
    return out.set(out.x * cos - out.y * sin, out.x * sin + out.y * cos);
  }
}