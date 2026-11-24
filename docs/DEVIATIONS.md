# Deviations from the docs

Every place the build differs from `docs/`, or decides something the docs leave open, with the reason. Numbers are from the test output shown during the build.

## D1. League-level re-levelling of four engine constants (Phase B)

**What:** `n_seq`, `xg`, `sp_xg` and `rating_scale` are overridden in `src/engine/calibration/league_relevel.json`. Every other constant is exactly `research/out/engine_params.json`. The parity test still runs the untouched prototype constants (`PROTOTYPE_PARAMS`) and passes all 12 cases.

| Constant | Before (prototype v0.5) | After |
|---|---|---|
| n_seq | 5.2467 | 4.9288 |
| xg | 0.1099 | 0.1066 |
| sp_xg | 0.0778 | 0.0755 |
| rating_scale | 0.90 | 1.00 |

**Why:** `research/tune_engine.py` levels shot volume and conversion on a single match between two equal, neutral teams. A full league with the template's strength spread and AI best-fit styles produces more goals than an equal match (mismatches are convex in goals), so calibration item 1 failed on goals per game.

| Item 1 metric (template league, 300 seasons) | Target | Before | After |
|---|---|---|---|
| Goals per game | 2.7 to 3.0 | 3.16 (fail) | 2.89 |
| Shots per team | 12.0 to 13.5 | 13.51 | 12.78 |
| Goals per shot | 0.10 to 0.125 | 0.117 | 0.113 |
| Draw rate | 21.5 to 25.5% | 22.4% | 23.6% |
| Home goal multiplier | 1.15 to 1.30 | 1.213 | 1.220 |
| Points-by-position RMSE | under 2.0 | 1.41 | 1.19 |
| Largest position error | at most 4.5 | 3.10 | 2.79 |

Strength response (item 2) after: log-shots slope 0.490, log-conversion slope 0.510. Slider balance (item 3) after: largest high-minus-low gap 0.61 points (line).

The Python reference league (its own `tune_engine_lib.league`, 3 leagues) gives 3.03 goals per game, so this is a gap in the reference, not in the port. Lowering volume alone (n_seq 4.86, xg 0.1068) compressed the table (champion 86.0, 20th 24.9, largest error 4.83), so `rating_scale` was refitted jointly using the `scale_search2.py` method (scales 0.95, 1.00, 1.05, 1.10 tried; 1.00 had the lowest RMSE). Strength response slopes are unchanged (they depend on `k` and `q`).

## D2. AI best-fit style uses expected points, not goal difference

`research/tune_engine_lib.best_fit_archetype` picks the archetype with the best goal difference against an average side, with the same random seed for every club. `docs/01` section 3 and section 6 say the AI picks its style "the same way par is calculated", and par is expected points, so `bestFitArchetype` maximises expected points (goal difference breaks ties), with common random numbers per club. Goal difference over-rewards high-tempo styles for strong sides.

## D3. Players-to-ratings pipeline details the docs leave open (Phase C)

- **Two normalisations.** Each slot composite (role attribute weights x position familiarity) is a z-score against the league's player population for that composite (all outfielders, or all keepers). The team value per phase is the involvement-weighted mean of slot z-scores, then a z-score across the 20 clubs times the template spread (`docs/03` section 3, step 4). Both sets of statistics are frozen at career start so genuine squad changes move ratings; the club mean is re-centred each summer so the league average stays at 0, which the engine assumes.
- **Role involvement.** A role's phase entry carries an involvement multiplier as well as attribute weights. A phase neither of a slot's roles defines counts at half weight with the generic composite for that phase.
- **Position familiarity in a slot** is 0.75 x the out-of-possession position's factor + 0.25 x the in-possession position's. The out-of-possession position is the team-sheet position; the in-possession position is where the role takes the player (an inverted full-back in midfield), so it is penalised less.
- **Rest defence count** comes from the in-possession shape (outfield players at depth 32 or less, which gives 2 to 4). It adds +0.05 rest defence, -0.03 chance creation and -0.02 progression per extra player behind the ball, because a weighted mean alone ignores headcount.
- **Set pieces.** Attack is 0.35 x the best taker's set-pieces z plus 0.65 x the mean z of the four best targets for the chosen corner routine (near, far, short). Defence uses the marking scheme's composite (zonal, man, hybrid) as the set-piece-defence composite. The AI picks the routine and scheme that suit its players.
- **Suitability stars** compare a player with peers natural or accomplished in the role's positions; the phase ratings never use those peer statistics (that would reward roles with weak peer groups).
- **Squad identity.** Each generated club gets an intended style drawn from its profile, and its starting positions follow that style's out-of-possession shape. Without this every squad was built around a 4-3-3, most AI clubs picked "Balanced", and league goals fell to 2.67 a game. With it, three generated leagues average 2.76.
- **Stamina baseline.** Generated stamina gets +5.5 so first-team players sit at roughly 12 to 17, the range the condition formulas and `research/rotation_lab.py` (stamina 11 to 18) assume. At the plain template level (mean 8.8) weekly recovery never caught up with the match drop.

## D4. Familiarity of AI clubs is 0.90

`docs` say your tactic is drilled to about 0.95. They do not say what the AI's familiarity is. The calibrated reference league (`research/lab_common.py`, `tune_engine_lib.py`) plays every AI club at 0.90 and your side at 0.95, so AI clubs drill to 0.90 and par simulates them at 0.90. With every club at 0.95 the season simulation drew only 21.6% of matches over five seasons, at the edge of the test band; at 0.90 it is 23.4%.

## D5. Things the docs leave open in the season systems (Phase D)

- **Goalkeepers tire at 40%** of the outfield rate (they are never substituted for fatigue and cover far less ground). Without it a Star keeper drifted under the forced-rest threshold every festive period, which put Star start shares below Important ones.
- **Calendar dates.** The rest-day pattern is exactly `research/rotation_lab.py`'s (4 fourteen-day breaks, the December midweek, the festive run, two later midweeks, 8 congested rounds). Round 18 is Boxing Day. That pattern spans 37 weeks, so the season runs from mid-August to the start of May, not late May: the missing weeks in a real season are cup and European weekends, which the game does not have, and adding blank weeks would make squads fresher than the calibrated lab.
- **Minutes correction** pushes non-XI players below their band up the replacement order and pushes ones well above it down (a squad player starting most weeks). It never benches an XI player. Breakthrough prospects in the XI also get the documented "minutes protected from overload": once over 60% of starts their planned rest chance rises by 0.2.
- **Substitutions** are planned at kick-off: the five most tired outfield starters (estimated condition at 60 minutes), like for like, in windows at 60-65, 70-75 and 80-85 minutes. A change that would clearly weaken the side is skipped unless the starter is really tired. The bench gap the engine uses is the rating drop from those swaps over five substitution slots, so fewer changes mean less gap.
- **Half-season Z** for the January rule is (first-half points - first-half par) / (7.3 / root 2), the half-season luck SD.
- **Lab tests with real players.** The situational (item 5) and January (item 6) tests use the Python labs' phase-rating squads against a generated real-player league, with the production familiarity rules. The rotation test (item 7) runs the real selection, condition and injury loop with real players and scores each match by 24 engine replays of the selected teams (the lab's low-noise expected points). The progression test (item 8) runs `development.ts` with the research model's synthetic season contexts.
- **v1 instruction set.** The six prototyped sliders (directness, tempo, width, line of engagement, defensive line, counter-press), the in- and out-of-possession shapes (rest defence derived from the IP shape), roles, set-piece routines and the in-game situation sliders are in. Build-up route, patience in the final third, creative freedom, overload side, pressing trap, tackling, cross engagement and the offside trap are not: each needs its own slider-balance pass (CLAUDE.md: never ship an unbalanced lever), and the exploit search would have to cover them.

## D6. Career systems the docs leave open (Phase E)

- **Club evolution through transfers.** Every club (yours included) has resources that follow `docs/04` section 5: next season's level relative to the league average is 0.85 x this season's plus a shock (SD 0.20; transfers and ageing add the rest of the real 0.30). Summer signings drift toward what resources buy (quality mean -0.3 SD plus half the gap). If an AI club is still more than 0.12 quality units away after its window, it makes up to three more moves (sells its best player abroad and replaces him, or signs above its level). Your club only gets the signing side, so the game never sells your players on its own. Without this, poaching and XI-relative signings polarised the league within six seasons (par 95 for the top club, 27 for the bottom).
- **Arrivals replace departures.** Summer arrivals are Poisson with mean 3.5, but at least the number of departures minus one. Independent draws sometimes gutted a squad (six out, one in).
- **Summer order.** Departures, then the board pick, then arrivals and the academy intake, then the cap check. `docs/07` lists the board pick after the cap check, but "Keep your star" (block a departure this summer) and "Targeted scouting" (this summer's signings) only mean something if the pick comes before arrivals. Keep your star reverses one sale, poaching or transfer request from this summer.
- **Board option effects** that the docs do not time: Elite coaching staff and Sports science last for the coming season; Youth investment lasts three seasons; Loan market access players return to their clubs the next summer.
- **Par.** Par uses each club's best-fit preset at full familiarity (yours 0.95, AI 0.90) with expected availability (each outfield starter missing 12% of matches, the keeper 5%, replaced by the best backup) and, for your club, the expected average chemistry over the matches it covers (your pairs' shared minutes projected forward). Taking chemistry at its pre-season value made par too low after a busy summer (your side beat par by +0.57 Z on average under par play); with the projection it is -0.03 Z.
- **Career length test.** `docs/01` section 4's "exactly par: median 6 seasons" comes from simulating the years-left rule. The Phase E test measures that rule under par play (autopilot on the best-fit preset), with relegation not ending the measured career. With every rule on, including relegation, the median par-play career over 24 random-tier careers is 3.5 seasons, because 30% of random starts are survival-tier clubs (rank 20 stays up only 8% of the time) and some midtable clubs drift down. Relegation still ends the career in the game.
- **January sacking record.** A January sacking is recorded against first-half par with the half-season Z.

## D7. UI decisions (Phase F)

- **Styling** is one global stylesheet with design tokens (CSS custom properties) rather than CSS modules or Tailwind. Same constraint (one accent colour, neutrals, red and green for deltas, light and dark), less ceremony.
- **The Club destination follows the season**: Club brief in pre-season, the January checkpoint in January, the season review after matchday 38, the summer page in summer, the career summary when it is over. The six rail destinations never change.
- **Primary action labels**: the four in `docs/07` plus "Continue to summer" on the review page (the step between "Review season" and "Start next season") and "New career" after the career ends.
- **Pre-season tactic edits are free** and saved with a button; January edits show the change cost and are confirmed. Situational sliders, roles and bench order have zero tactic distance.
- **Projected playing time** before a ball is kicked uses each role's typical start-share band (the selection rules' targets), labelled as projected.
- **Keyboard**: Tab through pitch slots (Enter selects), arrow keys on every slider, Enter on table rows, Esc closes the drawer and error messages, Space, Enter or Esc skips the results ticker, Alt+1 to Alt+6 jump between destinations.
- **Saves**: an autosave after every engine action plus three manual slots, in IndexedDB. The save carries a version number and loading a different version is refused with a message.

## D8. Readout, insights and the exploit search (Phase G)

- **Situation readouts are qualitative.** Each line comes from the engine's own terms (the deep-block fit `low_block_fit x fit x (box defence + screen profile)`, the instability of the pulled shape, the pressing and rest-defence profile) and says helps, hurts or roughly neutral. It does not simulate points: an exact figure would let you brute-force the sliders, which `docs/01` rules out (no friendlies).
- **Physical load cost** on the readout is 5.5 points per unit of tactical load a season, from `research/rotation_lab.py` (the high-press load of 0.45 costs about 2.5 points through fatigue).
- **January cost estimate** interpolates the January lab's pure-cost points by tactic distance (0.16 at 0.10 up to 3.30 at 1.00) and says it is before any benefit from a better fit.
- **Exploit search (item 4)** grids the six sliders at three levels (729 tactics) for five real-player squads at the same midtable level (balanced, pace and press, technical, physical, young), each with the shapes, roles and XI of its best-fit preset, against a generated league; the top 10 are re-scored with more replays. Shapes and roles are not in the grid: the slider grid is the lever set the balance pass covers, and searching shapes and roles would multiply the space by about 50.

## D9. Academy and default roles

- **Starting academies.** Every club starts with 4 to 8 academy prospects outside the 25 (`docs/04` section 3); each summer adds 2 or 3.
- **Promotion is cover, not a role.** A promoted prospect joins the 25 as Emergency backup; you give him the Breakthrough prospect role if you want him developed (`docs/04` section 7: "he can then be given the Breakthrough prospect role"). AI clubs promote only to keep at least 23 players.
- **Default playing-time roles** (career start, AI clubs, the par-play autopilot): in the favourite XI 2 Star, 4 Important, 5 Regular starter (by fit for the slot); the two under-21s outside the XI with the most potential are Breakthrough prospects; the first five other substitutes are Squad players, the rest of the bench Fringe, everyone else Emergency backup. Giving every teenager the prospect role (15 to 30% of starts) forced weak players into the side and dropped par-play careers to a median of 3.5 seasons.
