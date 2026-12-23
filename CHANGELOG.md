# Changelog

All notable changes to **Helios Orrery** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-23

### Added

- Interactive 3D orbital orrery built with Three.js, React 19, TypeScript, and Tailwind CSS.
- Three curated star system catalogs: **Sol System** (`G2V`), **TRAPPIST-1** (`M8V`), and **Kepler-186** (`M1V`).
- Pure Keplerian orbital mechanics solver (`src/orrery/kepler.ts`) with Newton-Raphson eccentric anomaly iteration, vis-viva velocity, and `node:test` unit test coverage.
- Procedural `CanvasTexture` surface, bump, roughness, cloud deck, planetary ring, and brass ecliptic dial maps with zero external asset dependencies.
- Animated GLSL star photosphere shader, directional Fresnel atmosphere scattering, multi-spectral starfield, instanced asteroid belt, and studio `RoomEnvironment` PBR lighting.
- Smooth exponentially damped camera transitions for focusing and tracking moving planets and stars, plus click raycasting with `OrbitControls`.
- Live Orbital Telemetry Card with inline SVG elliptical orbit diagram, periapsis/apoapsis metrics, true anomaly, insolation, orbital elements, and physical properties.
- Collapsible bottom control dock with system tabs, time-scale playback slider and presets, epoch date readout, layer toggles (`Orbits`, `Frame`, `Labels`), focus strip, and keyboard shortcuts (`Space`, `H`, `R`, `Esc`).
- Open-source documentation (`README.md`, `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and `CHANGELOG.md`).
