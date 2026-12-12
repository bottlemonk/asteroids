import * as THREE from 'three';
import { rand } from '../math/rand';

/**
 * One pooled THREE.Points system for all explosion bursts (ship death,
 * asteroid hits). Fixed buffer, ring-buffer cursor — zero allocation after
 * startup. Dead particles are parked beyond the camera's far plane so they
 * render as nothing.
 */
export class ParticleSystem {
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly life: Float32Array;
  private readonly positionAttr: THREE.BufferAttribute;
  private readonly points: THREE.Points;
  private cursor = 0;

  constructor(
    scene: THREE.Scene,
    private readonly max: number,
  ) {
    // Explicit assignment (not field initializers) so ordering vs. the
    // `max` parameter property is unambiguous.
    this.positions = new Float32Array(max * 3);
    this.velocities = new Float32Array(max * 2);
    this.life = new Float32Array(max);

    for (let i = 0; i < max; i++) {
      this.positions[i * 3 + 2] = -99999; // parked out of sight
    }

    const geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(this.positions, 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positionAttr);

    const material = new THREE.PointsMaterial({
      color: 0xffb36b,
      size: 4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });

    this.points = new THREE.Points(geometry, material);
    // Positions change every frame; the initial bounding sphere is useless.
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  /** Emit `count` particles from (x, y) in random directions. */
  burst(
    x: number,
    y: number,
    count: number,
    speedMin: number,
    speedMax: number,
    lifeMin: number,
    lifeMax: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;

      const angle = Math.random() * Math.PI * 2;
      const speed = rand(speedMin, speedMax);
      this.positions[idx * 3] = x;
      this.positions[idx * 3 + 1] = y;
      this.positions[idx * 3 + 2] = 0.5;
      this.velocities[idx * 2] = Math.cos(angle) * speed;
      this.velocities[idx * 2 + 1] = Math.sin(angle) * speed;
      this.life[idx] = rand(lifeMin, lifeMax);
    }
  }

  update(dt: number): void {
    let anyAlive = false;
    const drag = Math.exp(-1.5 * dt);

    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      anyAlive = true;

      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 2] = -99999;
        continue;
      }

      this.velocities[i * 2] *= drag;
      this.velocities[i * 2 + 1] *= drag;
      this.positions[i * 3] += this.velocities[i * 2] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 2 + 1] * dt;
    }

    if (anyAlive) this.positionAttr.needsUpdate = true;
  }

  clear(): void {
    for (let i = 0; i < this.max; i++) {
      this.life[i] = 0;
      this.positions[i * 3 + 2] = -99999;
    }
    this.positionAttr.needsUpdate = true;
  }
}