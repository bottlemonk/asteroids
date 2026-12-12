/**
 * Central tunables — see PLAN.md section 5.
 * All gameplay/feel values live here so M4 tuning is a single-file exercise.
 * Units: world units (u) and seconds (s).
 */

/** Logical playfield. Rendering frames it; wrapping is computed from it. */
export const WORLD = {
  width: 2000,
  height: 1400,
} as const;

export const SHIP = {
  /** Thrust acceleration while holding thrust (u/s²). */
  thrustAccel: 600,
  /** Speed cap (u/s). */
  maxSpeed: 500,
  /** Turn rate: 270°/s in radians. */
  rotSpeed: (270 * Math.PI) / 180,
  /** Exponential velocity damping per second (drift, not instant stop). */
  damping: 0.6,
  /** Collision radius, used from M2 onward. */
  radius: 20,
  /** Nose offset from center along heading (bullet spawn point, mesh length). */
  noseOffset: 22,
} as const;

export const CAMERA = {
  /** Vertical field of view in degrees. */
  fov: 50,
  /** Extra distance so the playfield never kisses the viewport edges. */
  fitMargin: 1.04,
} as const;

export const BULLET = {
  speed: 900,
  lifetime: 1.2,
  /** Collision radius. */
  radius: 4,
  /** Minimum seconds between shots (5 shots/s). */
  fireInterval: 0.2,
  /** Maximum bullets alive at once. */
  maxAlive: 4,
  /** Fraction of ship velocity added to bullet velocity. */
  inheritFactor: 0.25,
  /** Visual mesh radius (slightly larger than collision radius). */
  meshRadius: 5,
} as const;

export type AsteroidSize = 'large' | 'medium' | 'small';

export const ASTEROIDS = {
  /** Jittered geometry variants per size class (pooled, seeded). */
  variants: 6,
  /** Vertex jitter amount as a fraction of radius. */
  jitter: 0.22,
  /** Icosahedron subdivision level. */
  detail: 1,
  spinMin: 0.4,
  spinMax: 1.6,
  /** Fraction of parent velocity passed to split children. */
  splitInherit: 0.5,
  large: { radius: 90, speedMin: 80, speedMax: 140 },
  medium: { radius: 45, speedMin: 120, speedMax: 200 },
  small: { radius: 22, speedMin: 160, speedMax: 260 },
} as const;

/** Classic split rules: large → 2 medium → 2 small → destroyed. */
export const ASTEROID_CHILDREN: Record<AsteroidSize, AsteroidSize | null> = {
  large: 'medium',
  medium: 'small',
  small: null,
};

export const POOLS = {
  bullets: 8,
  /** Shared across all size classes (geometry is swapped on spawn). */
  asteroids: 96,
} as const;

/** Core game rules: lives, waves, respawn, extra life. */
export const GAME = {
  startLives: 3,
  /** Seconds of invulnerability (with blink) after respawn / game start. */
  respawnInvuln: 3.0,
  /** Seconds between ship explosion and respawn (or game over). */
  deathPause: 1.5,
  /** Seconds of quiet between clearing a wave and spawning the next. */
  waveDelay: 2.0,
  /** Extra life every this many points. */
  extraLifeScore: 10000,
  /** Wave N spawns N + waveBaseCount large asteroids. */
  waveBaseCount: 2,
  /** +5% asteroid speed per wave... */
  waveSpeedStep: 0.05,
  /** ...capped at +60%. */
  waveSpeedCap: 1.6,
  /** Invulnerability blink rate (Hz). */
  blinkHz: 8,
  /** Camera shake on ship death: peak offset (world units) and decay rate. */
  shakeMagnitude: 16,
  shakeDecay: 5,
} as const;

/** Points per asteroid size class (PLAN §2). */
export const SCORES: Record<AsteroidSize, number> = {
  large: 20,
  medium: 50,
  small: 100,
};

export const HIGH_SCORE_KEY = 'asteroids.highScore';

export const PARTICLES = {
  max: 600,
  shipDeath: { count: 40, speedMin: 120, speedMax: 420, lifeMin: 0.5, lifeMax: 1.0 },
  asteroidHit: {
    large: { count: 24, speedMin: 60, speedMax: 240, lifeMin: 0.35, lifeMax: 0.7 },
    medium: { count: 14, speedMin: 60, speedMax: 200, lifeMin: 0.3, lifeMax: 0.6 },
    small: { count: 8, speedMin: 50, speedMax: 160, lifeMin: 0.25, lifeMax: 0.5 },
  },
} as const;

/** Drifting rocks behind the title screen. */
export const ATTRACT_FIELD_SIZE = 6;

/** Static background star points (sizeAttenuation off → constant px size). */
export const STARFIELD = {
  count: 350,
} as const;