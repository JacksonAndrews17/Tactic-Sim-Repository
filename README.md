# Tactic Simulator

A browser management game for tactics nerds. You inherit a randomly generated squad at a club in a realistic 20-team league. You set playing-time roles, design in- and out-of-possession tactics and in-game situation sliders, and the 38-game season is simulated in two halves with a January checkpoint. The board judges you against what your squad *should* achieve. Beat that and you get more years in the job.

**Status:** built. The TypeScript engine, every screen in `docs/07` and the test suites are in `src/` and `tests/`. Everything the build decided on its own is listed in `docs/DEVIATIONS.md`.

## Repo map

| Path | What it is |
|---|---|
| `CLAUDE.md` | Rules Claude Code loads every session |
| `BUILD_PROMPT.md` | How to launch the one-shot build (model, effort, `/goal` text) |
| `BUILD_CHECKLIST.md` | Acceptance checklist, ticked with evidence during the build |
| `docs/01-game-design.md` | Core loop, tiers, par, job security, board upgrades, AI clubs, decisions |
| `docs/02-tactics-system.md` | FM26/FM27 reference, our settings and trade-offs, roles, familiarity, situational sliders, readout |
| `docs/03-match-engine.md` | Engine design, formulas, tuned parameters, calibration targets, exploit search |
| `docs/04-players-and-squads.md` | Attributes, ageing research, squad and league generation, club evolution, transfers, academy |
| `docs/05-squad-management.md` | Squad structure, playing-time roles, rotation, fitness, injuries, progression, match ratings |
| `docs/06-calibration-and-data.md` | Every number from real data, engine validation, all lab results and the iteration log |
| `docs/07-ui-ux.md` | Screens, squad planner, match visualiser, interaction rules |
| `docs/08-architecture-and-build.md` | Stack, module map, types, phased build order with gates, tests, acceptance criteria |
| `docs/sources.md` | Every external source and what it supports |
| `research/` | Python reference engine, labs, real Premier League data and outputs (`research/README.md`) |
| `src/engine/` | The game engine: pure TypeScript, seeded, runs in a Web Worker (`docs/08` section 2 module map) |
| `src/worker/`, `src/store/`, `src/ui/` | Worker protocol, Zustand stores, React screens and components |
| `tests/engine/` | Unit tests (`npm run test:unit`) |
| `tests/calibration/` | Calibration, parity, balance, exploit and lab tests (`npm run calibrate`, slow) |
| `tests/e2e/` | Playwright: two full seasons through the UI; screenshot capture (`SCREENSHOTS=1`) |
| `docs/DEVIATIONS.md` | Every place the build differs from the docs or decided something they leave open |

## Headline findings

1. **Luck is large, so the board judges points vs par.** Season points vary by about 7.3 (1 SD) on luck alone. **[Data]**
2. **The phase engine reproduces real football.** Shots, goals per shot, goals per game, home advantage, draw rate and points-by-position all match 26 seasons of Premier League data. **[Data]**
3. **Tactics matter and depend on the squad**, with no dominant setup after automatic balancing. **[Data]**
4. **Situational sliders cut both ways.** Sitting deep late costs an attacking, pressing side points and helps a solid defensive one. **[Data]**
5. **January has real upsides and steep costs.** Fixing a misfit tactic pays. A full overhaul for its own sake costs several points. **[Data]**
6. **Rotation, fitness and progression are calibrated.** Role-based rotation, injury rates from UEFA data, and continuous development whose age curves match the research. **[Data]**

Details and exact numbers: `docs/06-calibration-and-data.md`.

## Labels used in the docs

- **[Data]** computed from real Premier League results by the scripts in `research/`.
- **[Source]** published research, official figures or Football Manager material (`docs/sources.md`).
- **[Inference]** our reading of a computed result.
- **[Design]** our choice. Tunable, not a claim about the real world.

## After the build

```
npm install
npm run dev       # play at http://localhost:5173
npm run verify    # typecheck, lint, unit, calibration and e2e (the calibration suite takes several minutes)
npm run build     # static build in dist/
```

Shareable seeds: open `http://localhost:5173/?seed=K7Q2-M9XA` (optionally `&tier=Midtable`) to start from the same league and squad as a friend.
