import * as THREE from 'three';
import { ASTEROIDS, type AsteroidSize } from '../config';

/**
 * A single asteroid. Data + mesh handle; pooling, geometry-variant assignment
 * and splitting are owned by AsteroidSystem.
 */
export class Asteroid {
  readonly position = new THREE.Vector2();
  readonly velocity = new THREE.Vector2();
  size: AsteroidSize = 'large';
  /** Current size-class radius (collision). */
  radius = 0;
  /** Spin around screen-Z (radians/s, signed). */
  spin = 0;
  alive = false;

  constructor(readonly mesh: THREE.Mesh) {}

  spawn(
    size: AsteroidSize,
    x: number,
    y: number,
    vx: number,
    vy: number,
    spin: number,
    geometry: THREE.BufferGeometry,
  ): void {
    this.size = size;
    this.radius = ASTEROIDS[size].radius;
    this.position.set(x, y);
    this.velocity.set(vx, vy);
    this.spin = spin;
    this.alive = true;
    this.mesh.geometry = geometry;
    this.mesh.visible = true;
    this.mesh.rotation.z = Math.random() * Math.PI * 2;
    this.syncMesh();
  }

  release(): void {
    this.alive = false;
    this.mesh.visible = false;
  }

  update(dt: number): void {
    this.position.addScaledVector(this.velocity, dt);
    this.mesh.rotation.z += this.spin * dt;
    this.syncMesh();
  }

  private syncMesh(): void {
    this.mesh.position.set(this.position.x, this.position.y, 0);
  }
}