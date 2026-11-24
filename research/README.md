# research/

Python work behind the design: the reference engine, every lab, the real data and their outputs. Read-only during the TypeScript build. The TS port copies `out/*.json` into `src/engine/calibration/`.

## Pipeline

| Step | Script | What it does | Output (in `out/`) |
|---|---|---|---|
| 1 | `calibrate.py <rawdata dir>` | Real Premier League analysis: league-wide targets, points by position, team strengths, strength template by rank, luck, finish probabilities, volume vs quality split, persistence, promoted clubs | `calibration_report.md`, `season_summary.csv`, `points_by_position.csv`, `strength_template.json`, `finish_matrix.csv`, `team_seasons_shots.csv` |
| 2 | `tune_engine.py` | Fits the engine's level, slope and home parameters to the step 1 targets, then validates full simulated seasons (AI clubs pick their best-fit style) | `engine_params.json`, `engine_validation.json` |
| 3 | `balance_sliders.py 0 1 2 5`, then `3`, then `4` | For a neutral squad, makes both ends of each tactical slider worth about the same | `engine_params.json` (updated), `slider_balance.json` |
| 4 | `tune_engine.py` again | Re-levels after balancing | as step 2 |
| 5 | `tactic_lab.py` | 729-tactic grid search for three squad profiles, archetype comparison, mechanic checks | `tactic_lab.md`, `tactic_lab.json` |
| 6 | `situational_lab.py` | Lead and trail settings for an attacking-pressing squad vs a solid defensive one | `situational_lab.md`, `.json` |
| 7 | `january_lab.py` | Convex January familiarity costs vs real January benefits | `january_lab.md`, `.json` |
| 8 | `rotation_lab.py` | Playing-time roles, rotation, condition, injuries, calendar | `rotation_lab.md`, `.json` |
| 9 | `progression_model.py` | Continuous player development, validated against age-curve research | `progression_model.md`, `.json` |
| 10 | `export_fixtures.py` | 12 fully specified matchups with expected outcomes, for the TS parity test | `parity_fixtures.json` |

`engine_prototype.py` is the reference match engine (v0.5). `lab_common.py` and `tune_engine_lib.py` hold shared helpers (the AI league builder, squad profiles, season evaluation). `scale_search.py` and `scale_search2.py` are the one-off searches that set the rating scale. `quickcheck.py` is a quick smoke test.

Earlier versions are kept for the record: `out/tactic_lab_v02.md`, `_v03.md`, `_v04.md`, `out/engine_params_v04.json`, `out/engine_validation_v04.json`, `out/slider_balance_v04.json`.

## Raw data

`rawdata/` holds 26 Premier League seasons (2000-01 to 2025-26) from football-data.co.uk, as mirrored by `github.com/datasets/football-datasets`. `run_all.sh` re-downloads anything missing and runs the whole pipeline (about 45 minutes on a laptop).

## Requirements

Python 3.10+, numpy, pandas, scipy.
