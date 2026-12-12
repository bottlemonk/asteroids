import * as THREE from 'three';
import { CAMERA, GAME, STARFIELD, WORLD } from '../config';

/**
 * Owns renderer, scene, camera and lights. The camera is fixed top-down and
 * always frames the entire logical playfield regardless of window aspect:
 * the fit distance is the max of the vertical and horizontal requirements.
 * Also hosts the static starfield and the death camera shake.
 */
export class SceneRig {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private shakeMagnitude = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.scene.background = new THREE.Color(0x05070d);
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 10000);

    // Lights are unused by the ship's basic materials today; kept for the
    // standard-material entities (asteroids).
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2);
    keyLight.position.set(300, 400, 800);
    this.scene.add(keyLight);

    this.buildStarfield();
    this.resize();
  }

  /** Call on window resize. */
  resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.fitCamera();
    this.camera.updateProjectionMatrix();
  }

  add(object: THREE.Object3D): void {
    this.scene.add(object);
  }

  /** Peak camera-shake offset in world units (for tests/HUD). */
  get shakeAmount(): number {
    return this.shakeMagnitude;
  }

  addShake(magnitude: number): void {
    this.shakeMagnitude = Math.min(this.shakeMagnitude + magnitude, 40);
  }

  /** Decay the shake; call once per fixed step. */
  updateShake(dt: number): void {
    if (this.shakeMagnitude <= 0) return;
    this.shakeMagnitude *= Math.exp(-GAME.shakeDecay * dt);
    if (this.shakeMagnitude <= 0.05) this.shakeMagnitude = 0;
  }

  render(): void {
    if (this.shakeMagnitude > 0) {
      this.camera.position.x = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
      this.camera.position.y = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
    } else if (this.camera.position.x !== 0 || this.camera.position.y !== 0) {
      this.camera.position.x = 0;
      this.camera.position.y = 0;
    }
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Render stats for the frame just drawn (threejs-performance: renderer.info).
   * Counters reset at the start of each render(), so reading after a render
   * reports that frame. Tests use this to catch runaway draw calls/geometry.
   */
  renderInfo(): {
    calls: number;
    triangles: number;
    points: number;
    lines: number;
    geometries: number;
    programs: number;
  } {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      points: this.renderer.info.render.points,
      lines: this.renderer.info.render.lines,
      geometries: this.renderer.info.memory.geometries,
      programs: this.renderer.info.programs?.length ?? 0,
    };
  }

  private fitCamera(): void {
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const distForHeight = WORLD.height / 2 / Math.tan(halfFov);
    const distForWidth = WORLD.width / 2 / (Math.tan(halfFov) * this.camera.aspect);
    const distance = Math.max(distForHeight, distForWidth) * CAMERA.fitMargin;
    this.camera.position.set(0, 0, distance);
    this.camera.lookAt(0, 0, 0);
  }

  /** Static dim star points scattered behind the playfield. */
  private buildStarfield(): void {
    const positions = new Float32Array(STARFIELD.count * 3);
    const spreadX = (WORLD.width / 2) * 1.15;
    const spreadY = (WORLD.height / 2) * 1.15;
    for (let i = 0; i < STARFIELD.count; i++) {
      positions[i * 3] = (Math.random() * 2 - 1) * spreadX;
      positions[i * 3 + 1] = (Math.random() * 2 - 1) * spreadY;
      positions[i * 3 + 2] = -100 - Math.random() * 500;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0xa8c8e8,
      size: 2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    const stars = new THREE.Points(geometry, material);
    stars.frustumCulled = false;
    this.scene.add(stars);
  }
}