# Contributing

Guidelines for contributing to **Spacecraft Anomaly Intelligence (`SAT-07`)**.

## Branching

- `main`: stable, build-verified integration branch.
- Feature / fix branches: branch off `main` using short, descriptive kebab-case names:
  - `feat/real-model-adapter`
  - `fix/telemetry-range-sync`
  - `docs/data-contract-update`

## Commit Style

Use concise, imperative commit messages summarizing the exact scope:

```text
Add real dataset column mapping for mission telemetry
Fix heatmap timestamp join under custom UTC window
Update docs/DATA_CONTRACT.md with alert schema examples
```

## Pre-Commit Verification Checks

Before opening a pull request or pushing to `main`, run:

```bash
npm install
node scripts/generate-mock-data.mjs   # Optional: verify deterministic mock data generation
npm run build                          # Must exit 0 with no bundle errors
npm run preview                        # Smoke-test the production bundle locally
```

## Design & Architecture Guardrails

- **Data boundary:** All fetching and schema mapping must stay inside `src/data/adapter.js`. Never fetch or hardcode telemetry inside UI components.
- **Monochrome system:** Restrict UI colors to the 10 approved greyscale values in `src/styles/tokens.js` and `tailwind.config.js`. Zero border radius, `1px` hairline borders, no colored glows or shadows.
- **Code splitting:** Keep `Telemetry`, `Alerts`, and `SatelliteCanvasV3` lazy-loaded in `src/App.jsx` and `src/sections/Hero.jsx` so the initial JS payload remains compact.
