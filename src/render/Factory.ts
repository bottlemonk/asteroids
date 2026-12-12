import * as THREE from 'three';
import { ASTEROIDS, BULLET, type AsteroidSize } from '../config';

/**
 * Deterministic integer hash → [0, 1). Keyed on quantized vertex position so
 * duplicated vertices in non-indexed geometry get identical displacement
 * (no surface cracks), and on `seed` so each pooled variant looks different.
 */
function hash3(x: number, y: number, z: number, seed: number): number {
  let h =
    Math.imul(x + seed * 7919, 374761393) ^
    Math.imul(y + seed * 104729, 668265263) ^
    Math.imul(z + seed * 15485863, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Icosahedron with per-vertex radial jitter — no two variants look alike. */
export function buildAsteroidGeometry(size: AsteroidSize, seed: number): THREE.BufferGeometry {
  const { radius } = ASTEROIDS[size];
  const geo = new THREE.IcosahedronGeometry(radius, ASTEROIDS.detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const h = hash3(Math.round(v.x * 100), Math.round(v.y * 100), Math.round(v.z * 100), seed);
    const scale = 1 + (h - 0.5) * 2 * ASTEROIDS.jitter;
    pos.setXYZ(i, v.x * scale, v.y * scale, v.z * scale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** All jitter variants per size class, built once at startup. */
export function buildAsteroidVariants(): Record<AsteroidSize, THREE.BufferGeometry[]> {
  const out: Record<AsteroidSize, THREE.BufferGeometry[]> = { large: [], medium: [], small: [] };
  for (const size of ['large', 'medium', 'small'] as const) {
    for (let seed = 0; seed < ASTEROIDS.variants; seed++) {
      out[size].push(buildAsteroidGeometry(size, seed));
    }
  }
  return out;
}

export function createAsteroidMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x8f959e,
    flatShading: true,
    roughness: 0.95,
    metalness: 0.05,
  });
}

export function buildBulletMesh(): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(BULLET.meshRadius, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xd6f6ff }),
  );
}