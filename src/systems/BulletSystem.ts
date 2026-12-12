import * as THREE from 'three';
import { BULLET, POOLS } from '../config';
import { Bullet } from '../entities/Bullet';
import type { Ship } from '../entities/Ship';
import { buildBulletMesh } from '../render/Factory';
import { PhysicsSystem, type WorldLike } from './PhysicsSystem';
import type { InputIntent } from '../game/Input';

const tmpNose = new THREE.Vector2();
const tmpHeading = new THREE.Vector2();

/**
 * Pooled bullets: fire-rate limited, capped alive count, finite lifetime,
 * screen wrap. Zero mid-game allocation — the pool is built once.
 */
export class BulletSystem {
  /** The full pool (includes inactive bullets; check `alive`). */
  readonly bullets: Bullet[] = [];
  shotsFired = 0;

  private alive = 0;
  private fireCooldown = 0;

  constructor(
    scene: THREE.Scene,
    private readonly world: WorldLike,
  ) {
    for (let i = 0; i < POOLS.bullets; i++) {
      const mesh = buildBulletMesh();
      mesh.visible = false;
      scene.add(mesh);
      this.bullets.push(new Bullet(mesh));
    }
  }

  get aliveCount(): number {
    return this.alive;
  }

  update(dt: number, intent: InputIntent, ship: Ship, allowFire = true): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (allowFire && intent.fire && this.fireCooldown <= 0 && this.alive < BULLET.maxAlive) {
      this.fire(ship);
    }

    for (const bullet of this.bullets) {
      if (!bullet.alive) continue;
      if (!bullet.update(dt)) {
        this.alive -= 1;
        continue;
      }
      PhysicsSystem.wrap(bullet.position, this.world);
    }
  }

  /** Release a bullet (e.g. after a hit). Idempotent. */
  release(bullet: Bullet): void {
    if (!bullet.alive) return;
    bullet.release();
    this.alive -= 1;
  }

  clear(): void {
    for (const bullet of this.bullets) {
      if (bullet.alive) this.release(bullet);
    }
  }

  private fire(ship: Ship): void {
    const bullet = this.bullets.find((b) => !b.alive);
    if (!bullet) return; // pool exhausted (shouldn't happen with maxAlive < pool)

    ship.nosePosition(tmpNose);
    ship.heading(tmpHeading);
    bullet.spawn(
      tmpNose.x,
      tmpNose.y,
      tmpHeading.x * BULLET.speed + ship.velocity.x * BULLET.inheritFactor,
      tmpHeading.y * BULLET.speed + ship.velocity.y * BULLET.inheritFactor,
    );

    this.fireCooldown = BULLET.fireInterval;
    this.alive += 1;
    this.shotsFired += 1;
  }
}