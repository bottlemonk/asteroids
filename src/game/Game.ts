import {
  ATTRACT_FIELD_SIZE,
  GAME,
  PARTICLES,
  SCORES,
  WORLD,
  type AsteroidSize,
} from '../config';
import { Ship } from '../entities/Ship';
import { ParticleSystem } from '../entities/ParticleSystem';
import { PhysicsSystem } from '../systems/PhysicsSystem';
import { BulletSystem } from '../systems/BulletSystem';
import { AsteroidSystem } from '../systems/AsteroidSystem';
import { CollisionSystem } from '../systems/CollisionSystem';
import { WaveSystem } from '../systems/WaveSystem';
import { ScoreSystem } from '../systems/ScoreSystem';
import { SceneRig } from '../render/Scene';
import { Hud } from '../render/Hud';
import { Sfx } from '../audio/Sfx';
import { KeyboardInput } from './Input';
import { StateMachine, type GamePhase } from './StateMachine';

export interface GameState {
  phase: GamePhase;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  lives: number;
  wave: number;
  score: number;
  highScore: number;
  /** True while the ship is destroyed and waiting to respawn. */
  dead: boolean;
  /** True while respawn/spawn-protection invulnerability is active. */
  invuln: boolean;
  /** True while the thrust flame is showing. */
  flame: boolean;
  /** Retro wireframe rendering active. */
  wireframe: boolean;
  /** Current camera-shake offset (world units). */
  shake: number;
  bullets: { alive: number; fired: number };
  asteroids: { large: number; medium: number; small: number };
}

/**
 * Orchestrates the whole game (PLAN §4): phase state machine, fixed-step
 * simulation order (input → ship → bullets → asteroids → collisions → wrap),
 * waves, lives/respawn, scoring, particles and HUD.
 */
export class Game {
  readonly ship = new Ship();
  readonly sfx = new Sfx();
  private readonly input = new KeyboardInput();
  private readonly bullets: BulletSystem;
  private readonly asteroids: AsteroidSystem;
  private readonly particles: ParticleSystem;
  private readonly waves = new WaveSystem();
  private readonly score = new ScoreSystem();
  private readonly states = new StateMachine();
  private readonly hud = new Hud();

  private lives = GAME.startLives;
  private invulnTimer = 0;
  private wireframe = false;
  /** > 0 while the ship is destroyed and waiting to respawn (or end). */
  private respawnTimer = 0;
  /** > 0 counting down to the next wave after a field is cleared. */
  private waveDelayTimer = 0;
  private waveActive = false;

  constructor(private readonly rig: SceneRig) {
    this.rig.add(this.ship.mesh);
    this.bullets = new BulletSystem(rig.scene, WORLD);
    this.asteroids = new AsteroidSystem(rig.scene, WORLD);
    this.particles = new ParticleSystem(rig.scene, PARTICLES.max);
    this.hud.setHighScore(this.score.highScore);
    this.enterTitle();
  }

  // --- Phase transitions ---------------------------------------------------

  private enterTitle(): void {
    this.states.set('title');
    this.sfx.setThrust(false);
    this.asteroids.clear();
    this.bullets.clear();
    this.particles.clear();
    this.asteroids.spawnField(ATTRACT_FIELD_SIZE);
    this.ship.mesh.visible = false;
    this.hud.setBarsVisible(false);
    this.hud.setMessage('ASTEROIDS', 'PRESS SPACE TO START  ·  ← → ROTATE  ·  ↑ THRUST  ·  SPACE FIRE');
  }

  private startGame(): void {
    this.states.set('playing');
    this.sfx.setThrust(false);
    this.asteroids.clear();
    this.bullets.clear();
    this.particles.clear();

    this.score.reset();
    this.lives = GAME.startLives;
    this.waves.reset();
    this.invulnTimer = GAME.respawnInvuln; // spawn protection
    this.respawnTimer = 0;
    this.waveDelayTimer = 0;

    this.ship.reset();
    this.ship.mesh.visible = true;

    this.hud.setScore(0);
    this.hud.setHighScore(this.score.highScore);
    this.hud.setLives(this.lives);
    this.hud.setBarsVisible(true);
    this.hud.clearMessage();

    this.startWave();
  }

  private startWave(): void {
    const wave = this.waves.next();
    this.asteroids.setSpeedMultiplier(this.waves.speedMultiplier(wave));
    this.asteroids.spawnField(this.waves.asteroidCount(wave));
    this.hud.setWave(wave);
    this.waveActive = true;
  }

  private enterGameOver(): void {
    this.states.set('gameover');
    this.sfx.setThrust(false);
    this.score.persistHighScore();
    this.ship.mesh.visible = false;
    this.hud.setBarsVisible(false);
    this.hud.setMessage(
      'GAME OVER',
      `SCORE ${this.score.score}  ·  HIGH ${this.score.highScore}  ·  PRESS SPACE TO PLAY AGAIN`,
    );
  }

  /** Ship destroyed: explosion, shake, sound, then respawn (or end) after a pause. */
  private killShip(): void {
    this.lives -= 1;
    this.hud.setLives(Math.max(0, this.lives));
    this.sfx.play('death');
    this.rig.addShake(GAME.shakeMagnitude);
    const p = PARTICLES.shipDeath;
    this.particles.burst(
      this.ship.position.x,
      this.ship.position.y,
      p.count,
      p.speedMin,
      p.speedMax,
      p.lifeMin,
      p.lifeMax,
    );
    this.respawnTimer = GAME.deathPause;
  }

  // --- Per-frame ------------------------------------------------------------

  update(dt: number): void {
    this.rig.updateShake(dt);
    if (this.input.consumeWireframeToggle()) this.toggleWireframe();

    switch (this.states.phase) {
      case 'title':
        if (this.input.consumeStart()) {
          this.startGame();
          return;
        }
        this.asteroids.update(dt); // attract-mode drift
        this.particles.update(dt);
        return;

      case 'gameover':
        if (this.input.consumeStart()) {
          this.startGame();
          return;
        }
        this.asteroids.update(dt); // keep the field drifting behind the screen
        this.particles.update(dt);
        return;

      case 'playing':
        // Menu edges never leak into gameplay: a fire tap must not survive
        // to instantly restart the next game-over screen.
        this.input.discardStart();
        this.updatePlaying(dt);
        return;
    }
  }

  private updatePlaying(dt: number): void {
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    // Death pause → respawn or game over.
    if (this.respawnTimer > 0) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        if (this.lives > 0) {
          this.ship.reset();
          this.invulnTimer = GAME.respawnInvuln;
        } else {
          this.enterGameOver();
          return;
        }
      }
    }
    const shipAlive = this.respawnTimer <= 0;

    if (shipAlive) {
      this.ship.update(dt, this.input.intent);
      PhysicsSystem.wrap(this.ship.position, WORLD);
    }
    const firedBefore = this.bullets.shotsFired;
    this.bullets.update(dt, this.input.intent, this.ship, shipAlive);
    if (this.bullets.shotsFired > firedBefore) this.sfx.play('fire');
    this.asteroids.update(dt);

    // Bullet → asteroid hits: score, particles, split.
    const hits = CollisionSystem.bulletAsteroid(
      this.bullets.bullets,
      this.asteroids.activeAsteroids,
      WORLD,
    );
    let extraLives = 0;
    for (const hit of hits) {
      this.bullets.release(hit.bullet);
      extraLives += this.score.add(SCORES[hit.asteroid.size]);
      this.sfx.play(hit.asteroid.size === 'large' ? 'explodeLarge' : 'explodeSmall');
      const burst = PARTICLES.asteroidHit[hit.asteroid.size];
      this.particles.burst(
        hit.asteroid.position.x,
        hit.asteroid.position.y,
        burst.count,
        burst.speedMin,
        burst.speedMax,
        burst.lifeMin,
        burst.lifeMax,
      );
      this.asteroids.hit(hit.asteroid);
    }
    if (extraLives > 0) {
      this.lives += extraLives;
      this.hud.setLives(this.lives);
    }
    if (hits.length > 0) {
      this.hud.setScore(this.score.score);
      this.hud.setHighScore(this.score.highScore);
    }

    // Ship → asteroid hits (only while vulnerable).
    if (shipAlive && this.invulnTimer <= 0) {
      const hitAsteroid = CollisionSystem.shipAsteroid(
        this.ship,
        this.asteroids.activeAsteroids,
        WORLD,
      );
      if (hitAsteroid) this.killShip();
    }

    // Wave cleared only when the field is fully gone.
    if (this.waveActive && this.asteroids.totalActive === 0) {
      this.waveActive = false;
      this.waveDelayTimer = GAME.waveDelay;
    }
    if (this.waveDelayTimer > 0) {
      this.waveDelayTimer -= dt;
      if (this.waveDelayTimer <= 0) this.startWave();
    }

    this.particles.update(dt);
    this.syncShipVisibility();
    this.sfx.setThrust(this.respawnTimer <= 0 && this.input.intent.thrust);
  }

  /** Retro vector rendering toggle (V key). */
  private toggleWireframe(): void {
    this.wireframe = !this.wireframe;
    this.asteroids.setWireframe(this.wireframe);
  }

  /** Hide while dead; blink while invulnerable. */
  private syncShipVisibility(): void {
    if (this.respawnTimer > 0) {
      this.ship.mesh.visible = false;
    } else if (this.invulnTimer > 0) {
      this.ship.mesh.visible = Math.floor(this.invulnTimer * GAME.blinkHz) % 2 === 0;
    } else {
      this.ship.mesh.visible = true;
    }
  }

  render(): void {
    this.rig.render();
  }

  dispose(): void {
    this.input.dispose();
  }

  /** Snapshot for dev test hooks (see scripts/verify-*.mjs). */
  getState(): GameState {
    return {
      phase: this.states.phase,
      x: this.ship.position.x,
      y: this.ship.position.y,
      vx: this.ship.velocity.x,
      vy: this.ship.velocity.y,
      angle: this.ship.angle,
      speed: this.ship.velocity.length(),
      lives: this.lives,
      wave: this.waves.wave,
      score: this.score.score,
      highScore: this.score.highScore,
      dead: this.respawnTimer > 0,
      invuln: this.invulnTimer > 0,
      flame: this.ship.thrustFlameVisible,
      wireframe: this.wireframe,
      shake: this.rig.shakeAmount,
      bullets: { alive: this.bullets.aliveCount, fired: this.bullets.shotsFired },
      asteroids: {
        large: this.asteroids.countOf('large'),
        medium: this.asteroids.countOf('medium'),
        small: this.asteroids.countOf('small'),
      },
    };
  }

  /** Pose helper for dev test hooks. */
  placeShip(x: number, y: number, angle = 0, vx = 0, vy = 0): void {
    this.ship.place(x, y, angle, vx, vy);
  }

  /** Field helpers for dev test hooks. */
  spawnField(count: number, size: AsteroidSize = 'large'): void {
    this.asteroids.spawnField(count, size);
  }

  spawnAsteroid(x: number, y: number, size: AsteroidSize, vx = 0, vy = 0): void {
    this.asteroids.spawn(size, x, y, vx, vy);
  }

  clearAsteroids(): void {
    this.asteroids.clear();
    this.bullets.clear();
  }

  /** Intent injection for the bot playtester (dev hook). */
  setIntent(intent: {
    rotateLeft: boolean;
    rotateRight: boolean;
    thrust: boolean;
    fire: boolean;
  }): void {
    this.input.setIntent(intent);
  }

  /** Asteroid positions for aiming (dev hook; allocates — test-only). */
  getAsteroids(): { x: number; y: number; size: AsteroidSize }[] {
    const out: { x: number; y: number; size: AsteroidSize }[] = [];
    for (const asteroid of this.asteroids.activeAsteroids) {
      out.push({ x: asteroid.position.x, y: asteroid.position.y, size: asteroid.size });
    }
    return out;
  }

  /** Last-frame render stats for perf sanity checks (dev hook). */
  renderInfo(): ReturnType<SceneRig['renderInfo']> {
    return this.rig.renderInfo();
  }
}