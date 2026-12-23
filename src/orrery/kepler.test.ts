import test from 'node:test';
import assert from 'node:assert/strict';
import {
  solveEccentricAnomaly,
  eccentricToTrueAnomaly,
  computeOrbitState,
  computeOrbitalSpeedKmS,
  sampleOrbitPointsScene,
  formatSimulationDate,
  formatPeriod,
} from './kepler';
import { STAR_SYSTEMS } from './catalog';

test('solveEccentricAnomaly satisfies Kepler equation M = E - e sin(E)', () => {
  const eccentricities = [0, 0.0167, 0.2056, 0.5, 0.85, 0.95];
  const meanAnomalies = [0, 0.4, 1.2, Math.PI, 4.7, 6.1];

  for (const e of eccentricities) {
    for (const M of meanAnomalies) {
      const E = solveEccentricAnomaly(M, e);
      const residual = Math.abs(E - e * Math.sin(E) - M);
      assert.ok(residual < 1e-8, `Expected residual < 1e-8 for e=${e}, M=${M}, got ${residual}`);
    }
  }
});

test('circular orbit maintains constant distance equal to semi-major axis', () => {
  const orbit = {
    semiMajorAxisAU: 2.5,
    orbitRadiusScene: 25,
    eccentricity: 0,
    inclinationDeg: 0,
    ascendingNodeDeg: 0,
    argPeriapsisDeg: 0,
    meanAnomalyEpochDeg: 0,
    periodDays: 1000,
  };

  for (const day of [0, 125, 250, 500, 750, 999]) {
    const state = computeOrbitState(orbit, day, 1.0);
    assert.ok(Math.abs(state.radiusAU - 2.5) < 1e-9);
    const dist = Math.hypot(state.positionScene.x, state.positionScene.y, state.positionScene.z);
    assert.ok(Math.abs(dist - 25) < 1e-9);
  }
});

test('elliptical orbit hits exact perihelion and aphelion distances', () => {
  const orbit = {
    semiMajorAxisAU: 1.0,
    orbitRadiusScene: 20,
    eccentricity: 0.25,
    inclinationDeg: 0,
    ascendingNodeDeg: 0,
    argPeriapsisDeg: 0,
    meanAnomalyEpochDeg: 0,
    periodDays: 365,
  };

  const peri = computeOrbitState(orbit, 0, 1.0);
  const apo = computeOrbitState(orbit, 182.5, 1.0);

  assert.ok(Math.abs(peri.radiusAU - 0.75) < 1e-6, `Expected 0.75 AU, got ${peri.radiusAU}`);
  assert.ok(Math.abs(apo.radiusAU - 1.25) < 1e-6, `Expected 1.25 AU, got ${apo.radiusAU}`);
  assert.ok(peri.velocityKmS > apo.velocityKmS, 'Planet must move faster at perihelion than aphelion');
});

test('orbital inclination produces expected Y elevation', () => {
  const orbit = {
    semiMajorAxisAU: 1,
    orbitRadiusScene: 10,
    eccentricity: 0,
    inclinationDeg: 30,
    ascendingNodeDeg: 0,
    argPeriapsisDeg: 0,
    meanAnomalyEpochDeg: 90,
    periodDays: 360,
  };

  const state = computeOrbitState(orbit, 0, 1.0);
  // At nu = 90 deg, y = r * sin(30 deg) = 10 * 0.5 = 5
  assert.ok(Math.abs(state.positionScene.y - 5) < 1e-6, `Expected y=5, got ${state.positionScene.y}`);
});

test('eccentricToTrueAnomaly returns matching quadrant values', () => {
  assert.ok(Math.abs(eccentricToTrueAnomaly(0, 0.2) - 0) < 1e-9);
  assert.ok(Math.abs(eccentricToTrueAnomaly(Math.PI, 0.4) - Math.PI) < 1e-9);
  const nu = eccentricToTrueAnomaly(Math.PI / 2, 0.3);
  assert.ok(nu > Math.PI / 2 && nu < Math.PI);
});

test('vis-viva speed matches Earth mean orbital velocity at 1 AU around 1 M_sun', () => {
  const v = computeOrbitalSpeedKmS(1.0, 1.0, 1.0);
  assert.ok(Math.abs(v - 29.7847) < 0.01);
});

test('sampleOrbitPointsScene produces closed valid Float32Array', () => {
  const orbit = STAR_SYSTEMS[0].bodies[1].orbit!;
  const pts = sampleOrbitPointsScene(orbit, 64);
  assert.equal(pts.length, 64 * 3);
  for (let i = 0; i < pts.length; i++) {
    assert.ok(Number.isFinite(pts[i]));
  }
});

test('star system catalogs have unique IDs and valid monotonic orbital radii', () => {
  for (const sys of STAR_SYSTEMS) {
    const ids = new Set<string>();
    let lastRadius = 0;
    const stars = sys.bodies.filter((b) => b.kind === 'star');
    assert.equal(stars.length, 1, `System ${sys.id} must have exactly 1 host star`);

    for (const body of sys.bodies) {
      assert.ok(!ids.has(body.id), `Duplicate body id: ${body.id}`);
      ids.add(body.id);
      assert.ok(body.radiusScene > 0);
      if (body.orbit) {
        assert.ok(
          body.orbit.orbitRadiusScene > lastRadius,
          `Orbit radius for ${body.id} must exceed previous body`,
        );
        lastRadius = body.orbit.orbitRadiusScene;
        assert.ok(body.orbit.periodDays > 0);
        assert.ok(body.orbit.eccentricity >= 0 && body.orbit.eccentricity < 0.9);
      }
    }
  }
});

test('date and period formatting helpers produce clean labels', () => {
  assert.equal(formatSimulationDate(0), '2000-01-01');
  assert.equal(formatSimulationDate(366), '2001-01-01');
  assert.equal(formatPeriod(6.1), '6.10 d');
  assert.equal(formatPeriod(365.256), '365.3 d');
  assert.equal(formatPeriod(4332.59), '11.86 yr');
});
