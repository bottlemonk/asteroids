import * as THREE from 'three';
import { BULLET } from '../config';

/**
 * A single bullet. Data + mesh handle; lifecycle (spawn/expire/release) is
 * owned by BulletSystem's pool — bullets are never allocated mid-game.
 */
export class Bullet {
  readonly position = new THREE.Vector2();
  readonly velocity = new THREE.Vector2();
  readonly radius = BULLET.radius;
  age = 0;
  alive = false;

  constructor(readonly mesh: THREE.Mesh) {}

  spawn(x: number, y: number, vx: number, vy: number): void {
    this.position.set(x, y);
    this.velocity.set(vx, vy);
    this.age = 0;
    this.alive = true;
    this.mesh.visible = true;
    this.syncMesh();
  }

  release(): void {
    this.alive = false;
    this.mesh.visible = false;
  }

  /** Advance; returns false once the bullet has expired (and been released). */
  update(dt: number): boolean {
    this.age += dt;
    if (this.age >= BULLET.lifetime) {
      this.release();
      return false;
    }
    this.position.addScaledVector(this.velocity, dt);
    this.syncMesh();
    return true;
  }

  private syncMesh(): void {
    this.mesh.position.set(this.position.x, this.position.y, 0.5);
  }
}