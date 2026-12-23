import type { CelestialBodySpec, LiveOrbitalTelemetry, OrbitalElements } from './types';

/** Gravitational parameter of the Sun in AU^3 / day^2 * (km/s conversion factor) */
export const AU_IN_KM = 149_597_870.7;
export const EARTH_ORBIT_SPEED_KMS = 29.7847; // sqrt(GM_sun / 1 AU)
export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface OrbitState {
  meanAnomalyRad: number;
  eccentricAnomalyRad: number;
  trueAnomalyRad: number;
  /** Heliocentric radius in AU */
  radiusAU: number;
  /** Heliocentric radius in scene units */
  radiusScene: number;
  /** Position in scene space (Y-up ecliptic coordinate frame) */
  positionScene: Vec3;
  /** Position in astronomical units (Y-up ecliptic coordinate frame) */
  positionAU: Vec3;
  /** Instantaneous orbital speed in km/s */
  velocityKmS: number;
  /** Progress through current orbit from periapsis [0, 1) */
  orbitProgress: number;
}

/**
 * Wrap any angle in radians into [0, 2*PI).
 */
export function wrapAngleRad(rad: number): number {
  const m = rad % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
}

/**
 * Solve Kepler's Equation M = E - e * sin(E) for eccentric anomaly E
 * using Newton-Raphson iteration with safeguarded high-eccentricity seeding.
 */
export function solveEccentricAnomaly(meanAnomalyRad: number, eccentricity: number): number {
  const M = wrapAngleRad(meanAnomalyRad);
  const e = Math.max(0, Math.min(0.98, eccentricity));
  if (e < 1e-8 || M < 1e-12 || TWO_PI - M < 1e-12) {
    return M < 1e-12 || TWO_PI - M < 1e-12 ? 0 : M;
  }

  let E = e < 0.8 ? M + e * Math.sin(M) : Math.PI;
  for (let i = 0; i < 16; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const delta = f / fp;
    E -= delta;
    if (Math.abs(delta) < 1e-11) {
      break;
    }
  }
  return wrapAngleRad(E);
}

/**
 * Convert eccentric anomaly E to true anomaly nu (radians in [0, 2*PI)).
 */
export function eccentricToTrueAnomaly(eccentricAnomalyRad: number, eccentricity: number): number {
  const e = Math.max(0, Math.min(0.98, eccentricity));
  const halfE = eccentricAnomalyRad * 0.5;
  const sinNuHalf = Math.sqrt(1 + e) * Math.sin(halfE);
  const cosNuHalf = Math.sqrt(1 - e) * Math.cos(halfE);
  return wrapAngleRad(2 * Math.atan2(sinNuHalf, cosNuHalf));
}

/**
 * Rotate a point in the orbital plane (xOrb toward periapsis, zOrb perpendicular in plane)
 * into the 3D ecliptic Y-up coordinate frame used by Three.js.
 */
export function orbitalPlaneToEclipticYUp(
  xOrb: number,
  zOrb: number,
  inclinationRad: number,
  argPeriapsisRad: number,
  ascendingNodeRad: number,
  out: Vec3,
): Vec3 {
  const cosW = Math.cos(argPeriapsisRad);
  const sinW = Math.sin(argPeriapsisRad);
  const cosI = Math.cos(inclinationRad);
  const sinI = Math.sin(inclinationRad);
  const cosO = Math.cos(ascendingNodeRad);
  const sinO = Math.sin(ascendingNodeRad);

  // Rotate within orbital plane by argument of periapsis (omega)
  const x1 = xOrb * cosW - zOrb * sinW;
  const z1 = xOrb * sinW + zOrb * cosW;

  // Tilt around ascending node line (+X before Omega rotation) by inclination (i)
  const x2 = x1;
  const y2 = z1 * sinI;
  const z2 = z1 * cosI;

  // Rotate around ecliptic north pole (+Y) by longitude of ascending node (Omega)
  out.x = x2 * cosO + z2 * sinO;
  out.y = y2;
  out.z = -x2 * sinO + z2 * cosO;
  return out;
}

/**
 * Compute orbital speed in km/s via the vis-viva equation:
 * v = EARTH_ORBIT_SPEED_KMS * sqrt(M_star_solar * (2/r_AU - 1/a_AU))
 */
export function computeOrbitalSpeedKmS(
  radiusAU: number,
  semiMajorAxisAU: number,
  starMassSolar: number,
): number {
  if (radiusAU <= 0 || semiMajorAxisAU <= 0 || starMassSolar <= 0) {
    return 0;
  }
  const term = starMassSolar * (2 / radiusAU - 1 / semiMajorAxisAU);
  return term > 0 ? EARTH_ORBIT_SPEED_KMS * Math.sqrt(term) : 0;
}

/**
 * Compute complete 3D orbital state for given orbital elements at simulation day `simDays`.
 * Optional `target` object avoids allocations in hot animation loops.
 */
export function computeOrbitState(
  orbit: OrbitalElements,
  simDays: number,
  starMassSolar: number,
  target?: OrbitState,
): OrbitState {
  const meanMotion = TWO_PI / orbit.periodDays;
  const meanAnomalyRad = wrapAngleRad(orbit.meanAnomalyEpochDeg * DEG_TO_RAD + meanMotion * simDays);
  const eccentricAnomalyRad = solveEccentricAnomaly(meanAnomalyRad, orbit.eccentricity);
  const trueAnomalyRad = eccentricToTrueAnomaly(eccentricAnomalyRad, orbit.eccentricity);

  const cosE = Math.cos(eccentricAnomalyRad);
  const sinE = Math.sin(eccentricAnomalyRad);
  const oneMinusECosE = 1 - orbit.eccentricity * cosE;
  const semiMinorFactor = Math.sqrt(1 - orbit.eccentricity * orbit.eccentricity);

  const radiusAU = orbit.semiMajorAxisAU * oneMinusECosE;
  const radiusScene = orbit.orbitRadiusScene * oneMinusECosE;

  const xOrbAU = orbit.semiMajorAxisAU * (cosE - orbit.eccentricity);
  const zOrbAU = orbit.semiMajorAxisAU * semiMinorFactor * sinE;

  const xOrbScene = orbit.orbitRadiusScene * (cosE - orbit.eccentricity);
  const zOrbScene = orbit.orbitRadiusScene * semiMinorFactor * sinE;

  const incRad = orbit.inclinationDeg * DEG_TO_RAD;
  const argPRad = orbit.argPeriapsisDeg * DEG_TO_RAD;
  const ascRad = orbit.ascendingNodeDeg * DEG_TO_RAD;

  const out: OrbitState = target ?? {
    meanAnomalyRad: 0,
    eccentricAnomalyRad: 0,
    trueAnomalyRad: 0,
    radiusAU: 0,
    radiusScene: 0,
    positionScene: { x: 0, y: 0, z: 0 },
    positionAU: { x: 0, y: 0, z: 0 },
    velocityKmS: 0,
    orbitProgress: 0,
  };

  orbitalPlaneToEclipticYUp(xOrbScene, zOrbScene, incRad, argPRad, ascRad, out.positionScene);
  orbitalPlaneToEclipticYUp(xOrbAU, zOrbAU, incRad, argPRad, ascRad, out.positionAU);

  out.meanAnomalyRad = meanAnomalyRad;
  out.eccentricAnomalyRad = eccentricAnomalyRad;
  out.trueAnomalyRad = trueAnomalyRad;
  out.radiusAU = radiusAU;
  out.radiusScene = radiusScene;
  out.velocityKmS = computeOrbitalSpeedKmS(radiusAU, orbit.semiMajorAxisAU, starMassSolar);
  out.orbitProgress = meanAnomalyRad / TWO_PI;

  return out;
}

/**
 * Sample closed orbit path in scene coordinates for rendering crisp Keplerian ellipses.
 */
export function sampleOrbitPointsScene(orbit: OrbitalElements, segments = 192): Float32Array {
  const arr = new Float32Array(segments * 3);
  const semiMinor = orbit.orbitRadiusScene * Math.sqrt(1 - orbit.eccentricity * orbit.eccentricity);
  const incRad = orbit.inclinationDeg * DEG_TO_RAD;
  const argPRad = orbit.argPeriapsisDeg * DEG_TO_RAD;
  const ascRad = orbit.ascendingNodeDeg * DEG_TO_RAD;
  const tmp: Vec3 = { x: 0, y: 0, z: 0 };

  for (let i = 0; i < segments; i++) {
    const E = (i / segments) * TWO_PI;
    const xOrb = orbit.orbitRadiusScene * (Math.cos(E) - orbit.eccentricity);
    const zOrb = semiMinor * Math.sin(E);
    orbitalPlaneToEclipticYUp(xOrb, zOrb, incRad, argPRad, ascRad, tmp);
    arr[i * 3] = tmp.x;
    arr[i * 3 + 1] = tmp.y;
    arr[i * 3 + 2] = tmp.z;
  }
  return arr;
}

/**
 * Build live telemetry readout for a celestial body.
 */
export function buildLiveTelemetry(
  body: CelestialBodySpec,
  simDays: number,
  starMassSolar: number,
  luminositySolar: number,
): LiveOrbitalTelemetry {
  if (!body.orbit) {
    return {
      bodyId: body.id,
      distanceAU: 0,
      distanceMillionKm: 0,
      velocityKmS: 0,
      trueAnomalyDeg: 0,
      meanAnomalyDeg: 0,
      eccentricAnomalyDeg: 0,
      orbitProgress: 0,
      xAU: 0,
      yAU: 0,
      zAU: 0,
      perihelionAU: 0,
      aphelionAU: 0,
      solarFluxRelative: 0,
    };
  }

  const state = computeOrbitState(body.orbit, simDays, starMassSolar);
  const perihelionAU = body.orbit.semiMajorAxisAU * (1 - body.orbit.eccentricity);
  const aphelionAU = body.orbit.semiMajorAxisAU * (1 + body.orbit.eccentricity);
  const solarFluxRelative = luminositySolar / (state.radiusAU * state.radiusAU);

  return {
    bodyId: body.id,
    distanceAU: state.radiusAU,
    distanceMillionKm: (state.radiusAU * AU_IN_KM) / 1_000_000,
    velocityKmS: state.velocityKmS,
    trueAnomalyDeg: state.trueAnomalyRad * RAD_TO_DEG,
    meanAnomalyDeg: state.meanAnomalyRad * RAD_TO_DEG,
    eccentricAnomalyDeg: state.eccentricAnomalyRad * RAD_TO_DEG,
    orbitProgress: state.orbitProgress,
    xAU: state.positionAU.x,
    yAU: state.positionAU.y,
    zAU: state.positionAU.z,
    perihelionAU,
    aphelionAU,
    solarFluxRelative,
  };
}

/**
 * Format simulated Earth days elapsed relative to J2000.0 epoch as a crisp UTC date string.
 */
export function formatSimulationDate(simDays: number): string {
  const j2000Ms = Date.UTC(2000, 0, 1, 12, 0, 0);
  const ms = j2000Ms + simDays * 86_400_000;
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format an orbital period in a concise scientific label.
 */
export function formatPeriod(periodDays: number): string {
  if (periodDays < 100) {
    return `${periodDays.toFixed(2)} d`;
  }
  if (periodDays < 700) {
    return `${periodDays.toFixed(1)} d`;
  }
  return `${(periodDays / 365.256).toFixed(2)} yr`;
}
