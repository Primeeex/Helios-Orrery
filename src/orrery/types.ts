export type SystemId = 'sol' | 'trappist-1' | 'kepler-186';

export type TextureStyle =
  | 'sun'
  | 'red-dwarf'
  | 'orange-dwarf'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'rocky-exo'
  | 'ocean-exo'
  | 'ice-exo'
  | 'volcanic-exo'
  | 'moon';

export interface OrbitalElements {
  /** Semi-major axis in Astronomical Units (AU) */
  semiMajorAxisAU: number;
  /** Visual semi-major axis in Three.js world units (compressed for readability) */
  orbitRadiusScene: number;
  /** Orbital eccentricity (0 = circle, < 1 = ellipse) */
  eccentricity: number;
  /** Orbital inclination relative to reference plane in degrees */
  inclinationDeg: number;
  /** Longitude of ascending node (Omega) in degrees */
  ascendingNodeDeg: number;
  /** Argument of periapsis (omega) in degrees */
  argPeriapsisDeg: number;
  /** Mean anomaly at epoch (M0) in degrees */
  meanAnomalyEpochDeg: number;
  /** Sidereal orbital period in Earth days */
  periodDays: number;
}

export interface MoonSpec {
  id: string;
  name: string;
  radiusScene: number;
  orbitRadiusScene: number;
  periodDays: number;
  initialAngleDeg: number;
  inclinationDeg: number;
  color: string;
  textureStyle: TextureStyle;
}

export interface RingSpec {
  innerRadiusFactor: number;
  outerRadiusFactor: number;
  palette: [string, string, string, string];
  opacity: number;
  tiltAdjustDeg?: number;
}

export interface CelestialBodySpec {
  id: string;
  name: string;
  designation: string;
  kind: 'star' | 'planet';
  classification: string;
  textureStyle: TextureStyle;
  /** Visual radius in Three.js world units */
  radiusScene: number;
  /** Actual mean radius in km (for telemetry) */
  radiusKm: number;
  /** Actual radius relative to Earth (for planets) or Sun (for stars) */
  radiusRelativeLabel: string;
  /** Mass label (e.g. "1.00 M⊕" or "317.8 M⊕") */
  massLabel: string;
  /** Surface/cloud-top gravity in m/s^2 or g */
  gravityLabel: string;
  /** Mean equilibrium / surface temperature in Kelvin */
  tempK: number;
  /** Axial tilt (obliquity) in degrees */
  axialTiltDeg: number;
  /** Sidereal rotation period in Earth hours (negative = retrograde) */
  rotationPeriodHours: number;
  /** Primary display tint (for orbit tracks, UI swatch, and fallback) */
  color: string;
  /** Optional atmosphere shell tint */
  atmosphereColor?: string;
  atmosphereIntensity?: number;
  /** Optional cloud deck overlay */
  hasClouds?: boolean;
  /** Whether body sits inside the system's conservative habitable zone */
  inHabitableZone?: boolean;
  /** Optional planetary ring system */
  rings?: RingSpec;
  /** Optional orbiting moons */
  moons?: MoonSpec[];
  /** Physical description shown in telemetry card */
  summary: string;
  /** Atmospheric composition notes */
  atmosphereSummary: string;
  /** Discovery year or note */
  discoveryNote: string;
  /** Orbital elements (null for host star) */
  orbit: OrbitalElements | null;
}

export interface HabitableZoneSpec {
  innerAU: number;
  outerAU: number;
  innerScene: number;
  outerScene: number;
}

export interface AsteroidBeltSpec {
  innerScene: number;
  outerScene: number;
  count: number;
  verticalSpread: number;
  color: string;
}

export interface StarSystemSpec {
  id: SystemId;
  name: string;
  epochLabel: string;
  constellation: string;
  distanceLabel: string;
  spectralType: string;
  luminositySolar: number;
  starMassSolar: number;
  /** Visual framing radius for default overview camera */
  overviewDistance: number;
  /** Outer brass ecliptic calibration ring radius */
  eclipticRingRadius: number;
  /** Subtle descriptive subtitle */
  description: string;
  /** Lighting tint emitted from host star */
  starLightColor: string;
  /** Soft secondary corona color */
  coronaColor: string;
  habitableZone: HabitableZoneSpec;
  asteroidBelt?: AsteroidBeltSpec;
  bodies: CelestialBodySpec[];
}

export interface LiveOrbitalTelemetry {
  bodyId: string;
  distanceAU: number;
  distanceMillionKm: number;
  velocityKmS: number;
  trueAnomalyDeg: number;
  meanAnomalyDeg: number;
  eccentricAnomalyDeg: number;
  orbitProgress: number; // 0..1
  xAU: number;
  yAU: number;
  zAU: number;
  perihelionAU: number;
  aphelionAU: number;
  solarFluxRelative: number;
}

export interface LabelAnchor {
  id: string;
  name: string;
  color: string;
  kind: 'star' | 'planet';
  x: number;
  y: number;
  visible: boolean;
  isSelected: boolean;
}

export interface OrreryViewOptions {
  showOrbits: boolean;
  showFrame: boolean;
  showLabels: boolean;
}
