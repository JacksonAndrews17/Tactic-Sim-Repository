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
- **v1 instruction set.** The six prototyped sliders (directness, tempo, width, line of engagement, defensive line, counter-press), the in- and out-of-possession shapes (rest defence derived from the IP shape), roles, set-piece routines and the in-game situation sliders are in. Build-up route, patience in the final third, creative freedom, overload side, pressing trap, tackling, cross engagement and the offside trap were not in v1; they are added in D10.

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

## D10. The eight instructions (PR 1)

All eight are in the engine, the AI, the readout, the tactics screen and the tests. Every coefficient is in `src/engine/calibration/instructions.json` with its method and measured result; no existing constant changed.

- **Exact v1 behaviour at the defaults.** Each instruction is neutral at 0.5 (pressing trap at 0, offside trap off). At the defaults the engine takes exactly v1's random draws with v1's probabilities: an 11,400-match comparison against the v1 engine (detail on and off) showed zero differences in goals, shots, xG, segments, shot events and stats. Instructions that need extra randomness (expressive freedom, the offside trap, a split restart phase) only draw when they are active.
- **Engine mapping.**
  - *Build-up route*: gate 1 only. Through the press: retention gain `bu_ret` scaled by build-up profile plus keeper and centre-back passing. Over the press: bypasses a share of the press (`bu_skip`, like `dir_skip`) and loses retention, softened by runners (transition profile). Diminishing returns with directness: the through gain is multiplied by (0.5 + directness) and the over cost by (1.5 - directness), both 1 at directness 0.5, so the neutral balance is unchanged. Added after the first full exploit search found "through the press with directness 15" in every profile's best tactic and the technical squad's best at +8.5 over par.
  - *Patience*: gate 3. Shooting early adds volume (`pat_vol`, more for long-range shooters); working it into the box adds chance quality (`pat_q`, more for finishers).
  - *Creative freedom*: expressive adds a mean-neutral lognormal shock to chance quality each segment (SD `cf_sd`), plus a gain for flair (dribbling, vision, decisions) relative to the XI's average. Disciplined adds organisation to gates 1 and 2 (`cf_disc`).
  - *Overload side*: gate 3 shifts by the flank edge (your wide attackers on that side minus the other, plus the opponent's weaker defensive side), minus a predictability cost (`ov_cost`). Neutral at 0.5. Flank composites come from slots 1 and 7 (left) and 4 and 8 (right).
  - *Pressing trap*: an intensity slider plus a side. Adds press bite at any height (`trap_bite`, scaled by pressers and organisation), and the opponent progresses more easily through the zone it opens (`trap_open`, by their width).
  - *Tackling*: aggressive takes build-up and progression from the opponent (`tk_regain`, by tackling and aggression), gives them more set pieces (`tk_sp`), and adds fouls and cards (stats only, `tk_fouls`). Cards do not send players off: there is no red-card mechanic in the engine.
  - *Cross engagement*: contesting removes crossing chances (`ce_cross`, by wide players' work rate) and opens the inside (`ce_inside`).
  - *Offside trap*: removes some chances (`ot_cut`); each sequence reaching the final third can beat it (`ot_fail`, more with poor centre-back concentration, poor coordination, a high line and quick attackers), giving a one-on-one worth `ot_xg`.
- **Squad fit** for the instructions is a profile relative to the XI's own average outfield attribute (docs/03: fit is profile, not level), about 0.033 rating units per attribute point, clipped to plus or minus 0.3. Lab teams without players have zero fit.
- **Balance** (`scripts/balance-instructions.ts`, the `balance_sliders.py` method): neutral squad of rank-10 strength in the template league, high end 0.85 against low end 0.15 (offside on against off), one coefficient per instruction by bisection with common random numbers. Final high-minus-low at 1,200 replays: build-up route -0.62, patience +0.39, creative freedom -0.16, overload side 0.00 (symmetric by construction, so no coefficient), pressing trap +0.10, tackling -0.84, cross engagement +0.05, offside trap +0.01. The first pass found the pressing trap useless at a neutral press (its bite multiplied a press term that is zero at engagement 0.5); it got its own bite term and was re-balanced.
- **AI style defaults** apply to career clubs only (`ARCHETYPE_INSTRUCTIONS` in `tactics.ts`): Gegenpress tackles aggressively, traps wide and presses restarts hard; Control possession plays through the press, works it into the box and presses restarts; Vertical possession is expressive; Wing play shoots earlier and contests crosses; Direct goes over the press; Fluid counter is expressive; Low block counter holds cross engagement. The template league used by the calibration labs (`labs.ts`) keeps every instruction neutral, so the engine-level calibration items are unchanged. AI best-fit still works: across two generated leagues, clubs pick all 8 styles (v1: 6).
- **Tactic distance.** The slider-change term sums the absolute changes of the six sliders, the eight instructions (a toggle or a trap-side change counts as 1) and the restart press, divided by six (the slider count), so a pure slider change costs exactly what it did in v1 and an instruction change adds to it.
- **Old saves** load: missing instructions and restart settings default to neutral on load (no version bump).

## D11. Phase-specific pressing (PR 1)

- **Model.** The opponent's build-up sequences split into restarts from deep (goal kicks and other deep restarts) and settled possession. The restart share is fixed at 25% (`restart_share`). Each part uses its own line of engagement, defensive line and pressing-trap intensity; counter-pressing belongs to your own possession and is not phase-specific.
- **One out-of-possession shape.** The shapes model ties each of the 11 canonical slots to one OOP position, and the phase ratings, roles, position familiarity and chemistry pairs all read that one shape. A second OOP shape per phase would need a second rating set per match, so the shape stays single; only the settings differ by phase.
- **Exactness.** When the restart settings equal the settled ones (or there are none), the engine does not split and gives exactly today's results (unit test). Fatigue uses the time-weighted line of engagement.
- **Balance.** High press on restarts (engagement 0.85) against none (0.15), neutral otherwise: -0.13 points a season, so no coefficient was needed.

## D12. Situational substitutions (PR 1)

- At each substitution window (60, 70 and 80 minutes), a side in protect mode makes one of that window's planned changes a defensive one (a defender or defensive midfielder on for an attacker), and a side in push mode an attacking one (an attacker on for a defender). At most one per window, never more than the changes already planned, so the five-change budget and the windows are unchanged. The match view shows "Protecting the lead" or "Chasing the game".
- **Engine effect.** Each such change moves `sub_shift` = 0.02 rating units from attack to defence (protect) or the reverse (push), for the rest of the match, if the bench has the right kind of player. The first value, 0.04, broke the career-length test (median 4.5 seasons under par play, Z mean -0.19; par does not model situational changes). Diagnostic runs on the same 24 careers: no situational substitutions, median 6 (Z -0.02); 0.02, median 5 (Z -0.08); 0.01, median 5 (Z -0.16). Following the task's rule, the effect was made smaller (0.02) rather than the test changed.
- Engine teams without situational-sub data (the labs, par) are unaffected.

## D13. Coup signings (PR 1)

- AI clubs now make coup signings too (3% of summer signings, `docs/04` section 6). In v1 only your club could.
- A coup now comes from the band directly above the club's band and never higher. v1 drew it from four ranks up plus up to 0.3, which could land two bands above.

- **January departures** are Poisson 0.5 per club (`docs/04` section 6). v1 thinned the list of players who would leave anyway, which averaged 0.13; when that list is short, the window now tops it up with sales of squad players outside the favourite XI (measured 0.51).

## D14. Measurement hooks and test speed (PR 1)

- `transferObserver` in `transfers.ts` lets the measurement test see every club's moves. It is null in the game and has no effect on any result.
- The career-length test is unchanged. The calibration suite is CPU-bound with every core busy (the files already run in parallel processes), so splitting its 24 careers across worker threads would not shorten the suite's wall time.

## D15. Start next season (PR 1)

- After the board pick the squad is often over the 25 cap, which disabled "Start next season" with no explanation. The top bar now says what blocks it and links to the fix, and the release panel is at the top of the summer page.

## D16. Transfer churn retune (PR 1, requested after the first measurement)

**Measured cause** (diagnostic run, 2 careers x 5 seasons, per AI club and summer): contract expiries 2.40 departures, random and resource sales 1.20, poaching 0.58, retirements 0.54; arrivals 4.51 regular plus 0.64 resource replacements; and 1.01 forced releases a summer (your club: 1.9), because summer arrivals were "at least departures minus one" with no regard for the 25 cap.

**Changes** (the docs leave all three open; "AI renews 60 to 80% of wanted players" is kept):
- Summer arrivals: Poisson 3.5, at least departures minus one, and **never more than the room left under 25** (`summerArrivalCount`). Random signings can no longer force a release; only board-funded top-ups and academy promotions can.
- Expiring squad fillers are renewed half the time (was a quarter), the over-31 renewal penalty is x0.8 (was x0.6), and renewals run 2 to 5 years (was 1 to 4).

**Result** (same diagnostic): expiries 1.94, total AI departures 4.48 (was 4.74), arrivals 4.36 (was 5.28), forced releases 0.31 (was 1.01); your club 0.40 forced releases a summer (was 1.9). Club strength dynamics are unchanged (share of the resource gap closed each summer 0.51, was 0.48). The calibration suite was not re-run for this change (by request); the career-length test is the one most likely to move.

**Measurement corrections** (tolerances unchanged):
- Transfer volumes are now counted the way docs/04 section 6 defines them: first-team-relevant moves (a player in the favourite XI or the first seven substitutes), with all moves printed alongside.
- Club persistence is now measured from season results, as the real 0.85 / 0.30 was (each season's fitted strength includes a season of luck, about 0.22 net strength). Measured that way the game gives 0.83 / 0.32 before this retune; squad quality alone persists at about 0.98, which the first version of the test compared against the results-based target by mistake.

## D17. Role options by slot and shape (PR 1, requested)

Role options were chosen only by a slot's position in that phase, so a full-back stepping into midfield made every midfielder an "inverted full-back" option, and several roles were offered in positions where they make no sense. Options now come from `rolesForSlot(ip, oop, slot, side)`:
- Channel forward: strikers only (not wingers). Inside forward and wide playmaker: wide slots only (not the central attacking midfielder). False nine: strikers only.
- Tracking wide player: wide players and wing-backs only (not central midfielders).
- Inverted full-back: only the two full-back lanes (slots 1 and 4), including when that lane is a DM in possession; never a real midfielder.
- Shadow striker: attacking midfielders only, "plays off the striker and arrives in the box". New Second striker: a striker in a shape with two strikers.
- Overlapping centre-back: only the outside centre-backs of a three-man centre-back line.
- A lone striker out of possession "Stays high (counter outlet)"; "Wide outlet (stays high)" is for wide players.
- New in-possession shapes with two strikers, since none existed: 4-4-2 (back four) and 3-5-2 (back three, the right wide player becomes the second striker).

No role was removed, and attribute weights are unchanged. A role a slot no longer allows is replaced by the best allowed one (on load, after squad changes and after shape edits). Position-level suitability (stars, XI picking) ignores the shape-conditional roles.

**Effect, computed exactly rather than simulated** (every club of a generated league x every preset, ratings with the new and the v1 role rules): 18.5% of AI role assignments change, the mean phase rating moves by at most 0.007 rating units for any style (about 0.5 points a season by 67 points per rating unit) and by at most 0.016 for any club. The template league used by the calibration labs does not use roles, so it is unaffected. The calibration suite was not re-run.

**Selection fix found on the way:** a favourite resting for rotation could first be picked to cover another slot and then, if no replacement was good enough for his own slot, be put back in it, starting twice. He now cannot be used twice.

## D18. Sandbox positions (PR 3, requested)

Every outfield player can be placed anywhere on either phase's pitch (in possession, out of possession), the keeper anywhere in his penalty area. Model: `src/engine/positions.ts`. Constants, each with how it was derived: `src/engine/calibration/positions.json`. Scripts: `scripts/positions/` (derive-field, measure-j, exploit-bound, confirm, curvature).

**Exactness.** A tactic without custom positions (every AI club, every old save) takes the old code path with the same shape objects. With positions at the preset coordinates, the new path gives identical numbers (`===`) for every preset pair, slot and phase: shape weights, effective labels, position familiarity, rest defence, instruction fit, coverage penalty (zero), phase ratings with and without form noise, and bench gap (`tests/engine/positions.test.ts`, 32 pairs x 8 clubs). A pipeline fingerprint (ratings, bench gap, fit and availability-averaged ratings of 160 engine teams: generated squads x every style) has the same SHA-256 on this branch and on `build/tactic-simulator-v1`. Every calibration test only uses presets, so all are unchanged by construction; the slow suite was not re-run.

**The model as specified, with these decisions:**
- **Bandwidth h = 8.0, by the one-standard-error rule.** The leave-one-location-out error (a location, its mirror image and presets sharing the spot leave together) is flat: minimum RMSE 0.096 at h = 1.55, which is nearest-neighbour interpolation (field slopes of 1.4 to 2.3 per unit, a blend ring of 0.4 units: not smooth). Every h up to 8 is within one standard error of that minimum (SE over anchors), so the rule picks the smoothest of them: LOO RMSE 0.107.
- **Worst anchor gap.** At the LOO minimum it is 0.256 (chance creation at 92, 78, where 3-2-5 says right winger and 3-2-5 with wing-backs says right wing-back): pure label disagreement. At h = 8 it is 0.355 (rest defence at the 3-4-3's central midfield spot, label 0.3, neighbours' holding midfielders 0.8).
- **r0 = 6** (tacticDistance's own "has not moved"). **r1 = 15.4** = r0 + 1.5 x max over phases of gap / L_F, so fading the largest label gap is never steeper than the field's own steepest slope (binding phase: transitions, gap 0.338, L_F 0.054).
- **Outfield slots read a field fitted on outfield anchors only; the keeper reads every anchor.** As first built (one field over every anchor), an outfield player on his own goal line read keeper weights (build-up 0.5, rest defence 0.2, nothing in attack), so the exploit search parked weak players there to drop them out of phase averages. Memberships (labels, familiarity) already ignored keeper anchors; the weights now do too. LOO, gaps and Lipschitz constants were re-derived for this field.
- **The keeper stays in his penalty area**, always labelled GK, with his GK familiarity, and never counts in the flank, attacker or centre-back sets. Effective labels of outfield slots come from outfield labels only, so there is always exactly one keeper.
- **Coverage threshold: the tactic's own anchor presets' coverage, not the smallest over every preset.** With the smallest preset coverage as threshold, a preset with more coverage than the thinnest has slack, and emptying a zone down to it costs nothing while the weighted mean rewards dropping weak players: the search found +2.95 points for the pace-and-press squad (a weak winger and a weak centre-back parked behind the ball; transition coverage 4.1 down to 3.12 against a threshold of 3.1). Gains made above the threshold do not respond to lambda (x16: still +2.04), so the prescribed lambda bisection could not fix it. With the anchor's own coverage as threshold presets still pay zero, every squad was within the bound at lambda x1, and lambda stayed 0.05.
- **Rest defence stays within the docs' range of 2 to 4** (docs/02, the rest-defence row). The continuous count is as specified inside that range (exact at every preset). Unclamped, the first confirmation round's best shapes put 4.6 to 5.1 players behind the ball, worth far more in simulation than the neutral J says for high-line, counter-pressing squads.
- **Slot sets of the instruction fit** become memberships blended like everything else: flanks by x (1-D kernel, same h; in possession for the attacking side, out of possession for the defending side), the attacking slots 6 to 10 and the centre-backs by 2-D kernel membership. At preset coordinates they are exactly the slot-index and label sets.
- **J with paired streams.** `seasonPoints` gained an opt-in `crn` (one stream per fixture and replay) and `perRep` (per-replay points); the default is untouched. With one season-long stream a +-0.05 change desynchronises the draws after the first match and the pairing does nothing: the first J run had SEs of about 4.4 per phase and was discarded. J (season points per rating unit): BU 1.0, PG 2.1, CR 7.5, FN 4.8, TR 13.1, SP 3.3, PR 5.5, MB 1.4, BX 9.3, GK 4.7, RD 6.6, SD 2.9; SEs 0.65 to 2.4; sum 62.1 (SE 4.9) against the sanity scale of about 67.
- **UI.** Changing a preset shape resets that phase's positions (a new anchor). A phase dragged back exactly onto its preset drops its positions. Snap (on by default) moves a released player to the nearest preset spot within 5 units; arrow keys move a focused player 1 unit (Shift: 5) and never snap. Roles revalidate from the roles before the drag, so a label that flips and back costs nothing. Coverage shortfalls show in players' worth, never points (D8).

**Exploit bound** (deterministic, J . dRatings against each squad's best of 40 presets; 359,337 pipeline evaluations at the final rule): balanced +0.71, pace and press +0.70, technical +0.28, physical +0.62, young +0.38. Bound +1.5. The five best shapes start from four different preset pairs and are at least 9.4 units apart on average. `tests/calibration/positions.test.ts` re-checks the stored shapes against the bound and that they are local optima.

**Targeted simulations** (common random numbers, paired SEs):
- Confirmation, 400 replays: simulated vs predicted balanced +0.91 (0.24) vs +0.71, pace and press +0.75 (0.39) vs +0.70, technical +0.81 (0.24) vs +0.28, physical +0.69 (0.29) vs +0.62, young -0.04 (0.32) vs +0.38. A first round, before the 2-to-4 rest defence and the outfield-only field, simulated +1.40, +1.76, +1.88, +0.90 and +2.70 against predictions of +0.56 to +0.96; that is what found both problems.
- Linearity, 600 replays, balanced squad: small shape (three players 8 units off) predicted -0.11, simulated -0.46 (0.20); medium (all moved, mean 13 units) -10.78 vs -11.44 (0.38); large (mean 21 units) -15.94 vs -14.79 (0.40). The two large shapes miss the 0.5 tolerance. The second-order term for the worst phase (transitions) is H = 1.7 (SE 8.1) points per unit squared, adding +0.03 and +0.05: not the cause. Both misses are within one standard error of the prediction itself (J's SEs give the prediction SEs of 0.85 and 1.37 points for changes that large).

**Continuity.** A 0.1-unit drag of any slot on either pitch moves every phase rating by less than a bound derived from the field's Lipschitz constants (L_w = 1.5 G_ring / (r1 - r0) + L_F for weights, the membership slope for familiarity, a third of a body for rest defence, lambda / wbar for coverage) and the team's own slot z-scores: 40,080 checks on a grid, largest change 57% of its bound, largest bound 0.028 rating units.

**Compute.** Valuation simulations, the three allowed places: J 1,094,400 matches (two runs of 24 calls, the first discarded) plus 960,000 to build the template league twice; linearity 182,400 (two rounds) plus 68,400 and 480,000 for the curvature; confirmation 304,000 (two rounds). Total 3,089,200. Reproducing the exploit test's five squads means building its league (655,000 matches, deterministic) each time a script or test starts: 17 builds, 11,135,000 matches. Caching that league would cut it to one build.

## D19. Display: tactic comparison, phone layout, landing page (PR 5, requested)

UI only; `src/engine` is untouched, so every calibration and lab result is unchanged by construction.

- **Compare shows every tactic, not two** (docs/07 says "two tactics side by side"). With up to three tactics the pairwise view hid the third, and its headers were left-aligned over right-aligned values. The comparison (`src/ui/components/TacticCompare.tsx`, rows from `src/ui/compare.ts`) puts the active tactic first and every other tactic beside it in fixed-width columns, header and values centred in the same column. It adds each tactic's twelve phase ratings, familiarity, physical load and distance from the active tactic (one readout call per tactic, the same call the readout rail makes), then every setting grouped as on the Tactics screen, with players and roles per slot. Values that differ from the active tactic are highlighted; "Differences only" is on by default. The per-card Compare buttons became one "Compare all" button.
- **Phone layout (760 px and below).** The rail becomes a bottom tab bar; seed, theme and saves move to the foot of each page. The top bar keeps the club and the primary action on one line and puts the season facts underneath. Every multi-column grid becomes one column (KPI grids two), cards scroll sideways rather than the page, the match ticker drops its xG column, and the Tactics screen stacks pitch, readout, then instructions. Pitch dragging works by touch: only a drag that starts on a player stops the page scrolling. **Tablet (1024 px and below):** a narrower rail, the season facts on a second line, and the readout beside the pitch above the instructions.
- **Landing page** at the bare address (`#/home`; a `?seed=` share link still goes straight to the new-career form). It says what this is and who it is for, links into the new-career form, and offers to return to a career already open. Its pitch is real data: the 4-4-2 out-of-possession preset and the 3-2-5 in possession, slot by slot. The rail's title links back to it.
- **Tests.** `tests/ui/compare.test.ts` (unit: one value per tactic per row, exactly the changed settings flagged); `tests/e2e/display.spec.ts` (landing to career; three tactics compared with header and value text centres within 1.5 px, a check that measures 69 px on the old alignment; no sideways page scroll on any screen at 375 px). The two-season e2e now starts from the landing page.

## D20. Players leaving AI clubs never join your squad unrecorded (PR 6, bug fix)

**Bug.** A player poached from or sold by an AI club joins the destination club if it has room (`departures` in `src/engine/transfers.ts`), and the destination could be your club. He was added to your squad with no arrival move and no notification. In a summer this used up the room under 25 that your arrivals are capped by, so a summer with three departures could sign nobody, breaking "arrivals at least the departures minus one" (D16). Seed R6 had three such players in its first summer; R2 two, R5 one.

**Fix.** Those players join AI clubs only. Your squad changes only through your own window's recorded moves: departures, the board pick, random arrivals, the academy and releases. No random draw is added or removed, so every AI club's window is unchanged; your club no longer gains unrecorded players (about two a summer in the three careers checked), and the random arrivals that the cap used to block take their place.

**Effect on calibration.** None in season 1 (the first window it touches is the first summer's). From season 2 on only your club's squad differs, and par is recomputed from that squad each pre-season, so the board's judgement follows it. AI clubs' transfer measures (`v1-measures`) count AI windows only and move only through second-order changes in league results, so the slow suite was not re-run.

**Test.** `tests/engine/summer-arrivals.test.ts`: on R6, every new player in your squad after January and after `startSummer` is a recorded arrival, and targeted scouting signs at least the departures minus one. It failed before the fix (three unrecorded players).

## D21. Loaned-out players come back, and you decide (PR 6, requested)

The docs let you "release or loan" a player when a window takes you over 25 but say nothing of what a loan does; it was built as a release with a different label, so a loaned player never came back. Now a loan is a season away:

- **Away.** A player you loan out in January is back that summer; one loaned out in the summer is back the next. He is off the 25 meanwhile, kept on record (`Career.loansOut`), and develops and ages as a player getting regular football elsewhere (60% of minutes, a neutral 6.75 rating, on his own random stream so nobody else's development changes). His contract runs down each summer; if it runs out while he is away he leaves ("Contract expired while on loan"), which does not count as a departure from the 25 for the arrivals rule (D16, D20). An injury has healed by the time he is back.
- **Your call, after the board pick.** Each player back from loan waits on the Summer screen with three choices: bring him back (a recorded arrival at new-signing familiarity; the 25-man check follows), loan him out for another season, or release him. The choice opens after the board pick so the summer's signings are counted against the room under 25 first, keeping the arrivals rule intact. The next season cannot start until every player back from loan has a decision; the top bar says so.
- **Unchanged.** Loan market access players (on loan to you) still go back to their clubs each summer; loaning one of them out sends him back early. AI clubs do not loan. Careers without loans draw exactly the same random numbers as before.

Test: `tests/engine/loans.test.ts` (on R6, three players loaned in January: off the 25 and on record, due back and older in the summer, no decision before the board pick, no new season before every decision, then one brought back, one loaned again until the next summer, one released).

## D22. Shape picker, shape names and plain-language space notes (PR 7, requested)

UI only; the ratings model (D18) is unchanged.

- **Shape picker.** "Change shapes" opens a pop-up with every preset: the out-of-possession and in-possession shapes (six and ten at the time; twelve each since D23), each with a small pitch and its note. In-possession shapes are built for a back four or a back three (the slots pair up by index), so those needing the other back line are shown but disabled until the out-of-possession choice fits. Changing a shape puts that phase's players on the new shape's spots, as before.
- **Shape names follow the players** (`src/ui/shapeName.ts`). With nobody moved a phase shows its preset's name; with the lines unchanged, the preset's name marked "adjusted"; otherwise an FM-style name built from the lines the outfield players stand in (defence, defensive midfield, midfield, attacking midfield, attack; wide players sit a row higher), with "DM", "Wide" or "Narrow" as FM uses them, and "leaning left/right" when the shape's average position is well off centre. Example: "4-1-4-1 DM (custom)".
- **Warnings say what is wrong on the pitch, not how far you are from the preset.** For each phase with moved players: an empty flank or no width, fewer than two players protecting the middle of the box, nobody screening the defence or attacking the box, a shape leaning to one side, two players on almost the same spot. The engine's own thin-phase note now reads "where you have moved players, about N fewer contribute to it". These notes describe the shape; the points effect comes from the model as before (a player's contribution, comfort and roles follow where he stands, plus the coverage penalty).

## D23. Same preset shapes in both phases (PR 8, requested)

Out of possession offered six shapes and in possession ten, so only two out-of-possession shapes (5-4-1, 3-4-3) had a back three and most in-possession shapes had no same-named partner. Both phases now offer the same twelve presets (`src/engine/shapes.ts`), each with a same-named partner in the same back-line family, so every in-possession shape can be picked:
- New out of possession: 3-5-2, 3-2-5 (wing-backs), 4-2-3-1 (back four) for a back three; 3-2-5, 2-3-5, 3-2-4-1 for a back four. Each is that shape played without the ball: lines lower, the same players in the same slots as its in-possession partner.
- New in possession: 4-1-4-1 (back four) and 5-4-1 (back three).
- The shape picker, when a new out-of-possession choice rules out the current in-possession shape, now selects the in-possession shape of the same name.

AI styles still use their existing shape pairs, and every preset keeps exactly its ratings (D18), so AI teams and calibration targets are unaffected. The field constants are derived from the preset anchors, so `scripts/positions/derive-field.ts` was re-run (exact, no simulation). Before and after: h 8 to 7.8; r1 15.4 to 19.7 (binding phase TR to PR, worst anchor gap 0.3554 at ip 3-4-3 slot 5 to 0.3782 at oop 3-2-4-1 slot 1, a wing-back pressing high); smallest preset coverage PR 4.9 to 4.3 and BX 4.1 to 3.85 (record only); mean preset slot weight wbar per phase moves by at most 0.018 (SD 0.5288 to 0.547). These change only how moved players are rated: the fade from a preset slot to the field now runs from 6 to 19.7 units.

`scripts/positions/exploit-bound.ts` was re-run (deterministic search, no simulation, 90 preset pairs plus the 8 styles per squad). With the new anchors and lambda multiplier 1 the pace-press squad's best custom shape beat its best preset by 1.65 points, above the 1.5 bound, so the documented bisection raised the shared lambda multiplier from 1 to 2.844 (lambda 0.05 to 0.142). The gain is nearly flat in lambda (1.50 from x2 to x2.844, 1.47 at x4), so the multiplier lands high for a small cut. Custom gain over the best preset, before and after: balanced +0.72 to +0.53, pace-press +0.70 to +1.50 (best preset now 3-2-5 (wing-backs) / 4-2-3-1 (back four)), technical +0.28 to +0.58, physical +0.62 to +0.75, young +0.38 to +0.63. A preset pays no coverage penalty, so AI clubs, styles and every calibration target are unchanged; only players moved off preset spots are affected. The targeted simulations stored under `linearity` and `confirmation` were not re-run and describe the D18 constants.
