# Tactic Simulator

Browser football-management sim for tactics nerds: a random squad, in- and out-of-possession tactics, a 38-game season simulated in two halves with a January checkpoint, and a board that judges you against par.

The design is final. `docs/` is the spec. `research/` holds the calibrated Python reference engine, the real-data targets and every tuned constant. Build order and tests: `docs/08-architecture-and-build.md`. Acceptance: `BUILD_CHECKLIST.md`.

## Commands
- `npm run dev`: dev server
- `npm run verify`: typecheck + lint + unit + calibration + e2e. Must exit 0 before anything is called done
- `npm run build`: production build
- `npm run calibrate`: calibration and lab tests only (slow suite)
- Python reference (read-only): `cd research && python3 quickcheck.py`

## Rules
- IMPORTANT: if code and docs disagree, follow the docs. Where the docs are silent, pick the simplest option consistent with them and log it in `docs/DEVIATIONS.md`.
- `src/engine` is pure TypeScript: no React, no DOM, no `Math.random`. All randomness comes from the seeded PRNG in `src/engine/rng.ts`.
- One engine for every match, AI vs AI included.
- Tuned constants live in `src/engine/calibration/*.json`, copied from `research/out/`. Never edit a constant or a test tolerance just to make a test pass. If a change is truly needed, re-run the calibration suite and record the before and after in `docs/DEVIATIONS.md`.
- Every feature lands with a test. The calibration, balance, exploit, January, situational, rotation and progression tests must stay green.
- Squad rules: max 25 (11 starters, 10 substitutes, 4 reserves); 9 named substitutes on matchday; up to 5 substitutions. Situational sliders and playing-time roles cost no familiarity.
- UI: clean and data-dense. One accent colour, Inter or IBM Plex Sans, tabular numerals, Recharts for charts, TanStack Table for tables. No decorative animation, gradients or 3D.
- User-facing copy: no em dashes.
- Run the engine in a Web Worker. The UI never blocks during a simulation.
- When compacting, preserve: the current build phase, which gates have passed, open failures, and the list of modified files.
