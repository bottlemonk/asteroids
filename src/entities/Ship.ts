import * as THREE from 'three';
import { SHIP } from '../config';
import type { InputIntent } from '../game/Input';

/**
 * Player ship: Newtonian drift with thrust, rotation, and exponential
 * damping. The mesh is the classic dart silhouette (flat fill + bright
 * vector outline), nose pointing +Y at angle 0.
 */
export class Ship {
  /** Shared scratch vector for heading/nose math (avoids per-frame allocs). */
  private static readonly tmpHeading = new THREE.Vector2();

  readonly position = new THREE.Vector2(0, 0);
  readonly velocity = new THREE.Vector2(0, 0);
  /** Radians; 0 = nose pointing screen-up (+Y), increases counter-clockwise. */
  angle = 0;
  /** Collision radius (consumed by M2 collision system). */
  readonly radius = SHIP.radius;
  readonly mesh: THREE.Group;
  private readonly flame: THREE.Mesh;

  constructor() {
    const fill = new THREE.Mesh(
      Ship.buildFillGeometry(),
      new THREE.MeshBasicMaterial({ color: 0x10314a }),
    );
    const outline = new THREE.LineLoop(
      Ship.buildOutlineGeometry(),
      new THREE.LineBasicMaterial({ color: 0xbfe9ff }),
    );
    outline.position.z = 0.1; // avoid z-fighting with the fill

    // Thrust flame: cone pointing out the tail, additive-blended, flickered
    // per frame while thrusting. Child of the ship group, so it rotates along.
    const flameGeometry = new THREE.ConeGeometry(5, 16, 8);
    flameGeometry.rotateX(Math.PI); // apex toward -Y (tail direction)
    this.flame = new THREE.Mesh(
      flameGeometry,
      new THREE.MeshBasicMaterial({
        color: 0xffa63d,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.flame.position.set(0, -22, 0);
    this.flame.visible = false;

    this.mesh = new THREE.Group();
    this.mesh.add(fill, outline, this.flame);
  }

  /** True while the thrust flame is showing (for tests). */
  get thrustFlameVisible(): boolean {
    return this.flame.visible;
  }

  /** One fixed-timestep step of ship physics. */
  update(dt: number, intent: InputIntent): void {
    if (intent.rotateLeft) this.angle += SHIP.rotSpeed * dt;
    if (intent.rotateRight) this.angle -= SHIP.rotSpeed * dt;

    if (intent.thrust) {
      // Heading vector for angle measured from +Y, CCW-positive.
      this.velocity.x += -Math.sin(this.angle) * SHIP.thrustAccel * dt;
      this.velocity.y += Math.cos(this.angle) * SHIP.thrustAccel * dt;
    }

    // Flame flicker: randomize length/width every step while thrusting.
    this.flame.visible = intent.thrust;
    if (intent.thrust) {
      this.flame.scale.set(
        0.8 + Math.random() * 0.4,
        0.7 + Math.random() * 0.6,
        1,
      );
    }

    // Exponential damping: drift decays but never snaps to a stop.
    this.velocity.multiplyScalar(Math.exp(-SHIP.damping * dt));
    if (this.velocity.length() > SHIP.maxSpeed) {
      this.velocity.setLength(SHIP.maxSpeed);
    }

    this.position.addScaledVector(this.velocity, dt);
    this.syncMesh();
  }

  /** Teleport/pose helper — used by reset (M3) and dev test hooks. */
  place(x: number, y: number, angle = 0, vx = 0, vy = 0): void {
    this.position.set(x, y);
    this.velocity.set(vx, vy);
    this.angle = angle;
    this.syncMesh();
  }

  /** Unit heading vector (nose direction) written into `target`. */
  heading(target: THREE.Vector2): THREE.Vector2 {
    return target.set(-Math.sin(this.angle), Math.cos(this.angle));
  }

  /** Nose tip position written into `target` (bullet spawn point). */
  nosePosition(target: THREE.Vector2): THREE.Vector2 {
    const h = Ship.tmpHeading.set(-Math.sin(this.angle), Math.cos(this.angle));
    return target.copy(this.position).addScaledVector(h, SHIP.noseOffset);
  }

  reset(): void {
    this.place(0, 0);
  }

  private syncMesh(): void {
    this.mesh.position.set(this.position.x, this.position.y, 0);
    this.mesh.rotation.z = this.angle;
  }

  private static buildFillGeometry(): THREE.ShapeGeometry {
    const s = new THREE.Shape();
    s.moveTo(0, 22); // nose
    s.lineTo(-14, -16); // left tail
    s.lineTo(0, -9); // tail notch
    s.lineTo(14, -16); // right tail
    s.closePath();
    return new THREE.ShapeGeometry(s);
  }

  private static buildOutlineGeometry(): THREE.BufferGeometry {
    const points = [
      new THREE.Vector3(0, 22, 0),
      new THREE.Vector3(-14, -16, 0),
      new THREE.Vector3(0, -9, 0),
      new THREE.Vector3(14, -16, 0),
    ];
    return new THREE.BufferGeometry().setFromPoints(points);
  }
}