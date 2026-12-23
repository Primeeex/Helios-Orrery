# Helios Orrery

An interactive 3D solar system and exoplanet orbital orrery built with **Three.js**, **React**, **TypeScript**, and **Tailwind CSS**.

Explore the **Sol System**, **TRAPPIST-1**, and **Kepler-186** framed inside a brushed-brass degree-graduated ecliptic dial and habitable-zone indicator, with real Keplerian orbital math, procedural planetary textures, custom GLSL star shaders, smooth camera tracking, and live orbital telemetry cards.

## Features

- **Three Curated Star Systems**
  - **Sol System** (`G2V`) — The Sun, eight major planets, orbiting moons (Luna, Io, Europa, Titan), Saturn's and Uranus's ring systems, and an instanced main-belt asteroid field.
  - **TRAPPIST-1** (`M8V`) — Ultracool red dwarf star with seven compact Earth-sized worlds (`b`–`h`) and a habitable zone spanning planets `e`, `f`, and `g`.
  - **Kepler-186** (`M1V`) — Five-planet system in Cygnus featuring habitable-zone Earth analog `Kepler-186f`.
- **Keplerian Orbital Mechanics**
  - Newton-Raphson solver for Kepler's equation ($M = E - e \sin E$) handling eccentricity, inclination, argument of periapsis, and longitude of ascending node.
  - Instantaneous orbital velocity computed via the vis-viva equation ($v = \sqrt{\mu (2/r - 1/a)}$).
- **Procedural 3D Craft (Zero External Asset Dependencies)**
  - Deterministic `CanvasTexture` albedo, bump, roughness, cloud deck, ring, and horological ecliptic dial maps.
  - Custom GLSL animated stellar granulation photosphere and directional Fresnel atmosphere scattering shaders.
  - Studio PBR lighting with `ACESFilmicToneMapping` and procedural `RoomEnvironment` reflections.
- **Interactive Controls & Live Telemetry**
  - Collapsible bottom control dock with system tabs, play/pause, logarithmic time-scale slider (`0.1` to `180` Earth days/sec) plus quick presets, live epoch date, layer toggles (`Orbits`, `Frame`, `Labels`), and a body focus strip.
  - Click any star, planet, or focus button for smooth exponentially damped camera tracking alongside a live **Orbital Telemetry Card** featuring an inline SVG elliptical orbit diagram.
- **Performance & Accessibility**
  - Automatic software-WebGL detection (`isSoftwareGl`) with `afterDraw` frame pacing so the scene stays responsive without a discrete GPU.
  - Zero-allocation animation loop with pre-allocated math helpers and instanced asteroid geometry.

## Controls & Keyboard Shortcuts

| Input | Action |
| --- | --- |
| **Drag** | Orbit around the system or currently focused body |
| **Scroll / Pinch** | Zoom in and out |
| **Click body / label** | Focus camera and open orbital telemetry card |
| `Space` | Play / Pause simulation |
| `H` | Hide / Show bottom control dock |
| `R` / `Esc` | Reset camera to system overview |

## Getting Started

### Prerequisites

- Node.js 20+ (22+ recommended)
- npm

### Installation

```bash
git clone <repository-url>
cd helios-orrery
npm install
```

### Development

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run Keplerian orbital math and catalog unit tests via `tsx --test` |
| `npm run clean` | Remove build output (`dist/`) |

## Project Structure

```text
src/
├── App.tsx                    # Top-level app shell, state, keyboard shortcuts
├── index.css                  # Tailwind v4 theme fonts and custom slider styles
├── main.tsx                   # React root mount
├── components/
│   ├── OrreryViewport.tsx     # Isolated Three.js WebGL renderer, camera tracking, raycasting
│   ├── ControlDock.tsx        # Collapsible bottom control dock and focus strip
│   └── TelemetryCard.tsx      # Orbital telemetry readout with SVG ellipse diagram
└── orrery/
    ├── types.ts               # Shared TypeScript interfaces
    ├── kepler.ts              # Pure Keplerian solver, vis-viva velocity, formatters
    ├── kepler.test.ts         # node:test unit tests for orbital math and catalogs
    ├── catalog.ts             # Sol, TRAPPIST-1, and Kepler-186 astronomical data
    ├── textures.ts            # Procedural CanvasTexture generators
    └── models.ts              # Composite 3D builders, GLSL shaders, brass frame, starfield
```

## Contributing

Contributions are welcome — especially new exoplanet catalogs, improved procedural textures, and accessibility enhancements. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## License

Licensed under the **MIT License**. See [LICENSE](LICENSE) for full details.
