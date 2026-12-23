# Contributing to Helios Orrery

Thank you for your interest in contributing to **Helios Orrery**!

## Ways to Contribute

- **Report bugs** — Open an issue describing the star system, browser/GPU, steps to reproduce, and expected behavior.
- **Add exoplanet systems** — Extend `src/orrery/catalog.ts` with verified astronomical parameters (semi-major axis in AU, eccentricity, inclination, orbital period, radius, equilibrium temperature, and conservative habitable-zone bounds).
- **Enhance procedural rendering** — Improve planetary `CanvasTexture` shaders, atmosphere scattering, ring profiles, or brass observatory geometry inside `src/orrery/textures.ts` and `src/orrery/models.ts`.
- **Refine orbital math & tests** — Keep pure calculations inside `src/orrery/kepler.ts` and cover new helpers with deterministic unit tests in `src/orrery/kepler.test.ts`.

## Local Development Workflow

1. Fork the repository and create a feature branch:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Before opening a pull request, run checks:
   ```bash
   npm test
   npm run lint
   npm run build
   ```

## Coding Guidelines

- **TypeScript strictness**: Keep modules cleanly typed and free of `any` where practical.
- **Zero external media URLs**: All textures, shaders, and geometry must remain procedurally generated so the app works reliably offline and without 404s.
- **Render-loop discipline**: Avoid allocating `THREE.Vector3` / `THREE.Matrix4` objects inside `tick()` and avoid calling React `setState` at 60 Hz.
- **Accessible UI**: Use native `<button>`, labeled form inputs, and `focus-visible` states. Avoid `backdrop-filter` directly over the active WebGL `<canvas>`.
- **Commit style**: Use clear, imperative commit messages (e.g., `Add Proxima Centauri system catalog`).

## License

By contributing to Helios Orrery, you agree that your contributions will be licensed under the project's [LICENSE](LICENSE).
