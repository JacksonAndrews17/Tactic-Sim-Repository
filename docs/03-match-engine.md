# 03. Match engine

Labels: **[Data]** from our analysis, **[Source]** published research or FM material, **[Design]** our choice.

A working reference implementation is in `research/engine_prototype.py` (version 0.5). The production engine is a TypeScript port of it that must pass the same calibration tests and match `research/out/parity_fixtures.json`: 12 fully specified matchups with the Python engine's expected outcomes.

## 1. Options considered

| Option | How it works | Tactics feel | Calibration | Build effort | Verdict |
|---|---|---|---|---|---|
| A. Strength + dice | Team ratings give expected goals (Poisson), tactics nudge ratings | Weak: tactics are just modifiers | Easy | Days | Too shallow for tactics nerds |
| B. Phase-based possession engine | Each attack must pass build-up, progression and chance-creation gates. Tactics and players change the odds at each gate. Turnovers create transitions | Strong and explainable | Medium, already done in the prototype | Weeks | **Chosen** |
| C. 2D agent simulation (FM style) | Every player moves on a pitch, frame by frame | Strongest, but opaque | Very hard | Months to years | Out of scope |

Option B keeps the bit that matters (tactics change *how* goals happen) and drops the bit that costs years (player movement). It also produces stats that map directly onto tactical concepts, which is what lets the game explain results.

## 2. How a match is simulated

A match is **9 segments of 10 minutes**, so "the last 20 minutes" is exact. In each segment, each team gets a number of attacking sequences (about 5.3 per team per segment at neutral tempo after tuning). Every sequence runs through gates:

1. **Build-up** (your build-up rating vs their pressing). Fail here and it's a *turnover in your third*. A share of those become **high turnovers**, and that share rises with the opponent's press height.
2. **Progression** (your progression vs their mid-block). Modified by:
   - their line height (compactness)
   - gaps if their press and line are disconnected
   - bonus space if you beat a high press
   - tempo and narrow overloads, if your players can execute them.
3. **Chance creation** (your creation vs their box defence). Modified by:
   - exposure in behind a high line, scaled by your pace vs their recovery pace
   - a crowded box against a deep block, which only works as well as their box defenders allow
   - width
   - directness against a high line.
4. **Shot.** Goal probability depends on chance creation and finishing vs box defence and goalkeeping, plus chance type (transition chances are better, wide crossing chances are worse).

Alongside open play:
- **Transitions.** High turnovers and some midfield turnovers hand the opponent a counter-attack that skips straight to the final gate. It's contested by your rest defence. Your counter-press can kill some of these at source (and if it's bypassed, the counter is more dangerous).
- **Set pieces.** A small independent stream of corners and free kicks, with more of them for wide-playing teams.
- **Situational sliders.** From each slider's start minute, the team's tactic is pulled toward the protect or push target shape, with instability for teams pulled far from their normal style (`02-tactics-system.md` section 6). A protecting team slows the whole game down.
- **Natural game-state behaviour.** From half-time, a leader takes slightly fewer risks and a trailer slightly more, whatever the sliders say (`state_shift`). This plus the sliders gives realistic draw rates without a statistical fudge.
- **Fatigue and substitutions.** High press, high tempo and counter-pressing add physical load, which erodes pressing and recovery pace in the last half hour. Up to five substitutes come on from 60 minutes, cutting late fatigue by 40%. Each one brings the team's rating down by the bench's quality gap, so a thin bench costs you late on.
- **Home advantage.** A small edge on both the home side's attack and defence.

Every probability is a logistic function: `p = sigmoid(intercept + k x (attacker rating - defender rating) + tactical terms - coordination penalty)`.

**Ratings are recomputed every matchday** from the players actually selected: their current attributes (which develop a little every week, see `05-squad-management.md` section 5), their condition, their roles and the shape. The engine therefore always plays the squad you have now, not the squad you had in August.

### Fit: why the same tactic is good for one squad and bad for another

**[Design]** Each tactical payoff is multiplied by how well the relevant players suit it, measured against the squad's own average so that fit is about *profile*, not overall level:
- Press bite scales with your pressing rating, and is blunted by a disconnected line and poor organisation.
- Patient short build-up only gains retention if your build-up rating supports it. Direct play's retention cost is softened by pace and runners.
- Exposure in behind a high line scales with their pace vs your recovery pace.
- Width pays off in proportion to your crossing and aerial edge over their box defence.
- Counter-press regains scale with your pressers and your organisation.
- A deep block's value scales with your box defending and midfield screen.

### Chemistry and familiarity in the engine

Both feed one coordination penalty per team: `coord = 1.0 x (1 - chemistry) x 0.5 + 1.6 x (1 - familiarity) x 0.5`, plus situational instability while a situational mode is active. It subtracts from your build-up, progression and (half weight) chance-creation gates, and weakens your press bite, compactness and counter-press regains when defending. Finishing and goalkeeping are untouched. That split follows the squad-stability research (see `02-tactics-system.md`).

## 3. Ratings: from players to phases

Phase ratings (all in "net strength units", where 0 is league average):

| Attacking | Defending |
|---|---|
| BU build-up | PR pressing |
| PG progression | MB mid-block / midfield screen |
| CR chance creation | BX box defence |
| FN finishing | GK goalkeeping |
| TR transitions (pace, runners) | RD rest defence and recovery pace |
| SP set-piece attack | SD set-piece defence |

**Pipeline [Design]:**
1. For each slot, the player's role defines attribute weights per phase (see `02-tactics-system.md` section 4).
2. Each slot's contribution is `role weight x attribute composite x position familiarity factor`.
3. Shape weights decide how much each slot counts for each phase (a back three counts more for rest defence, a 2-3-5 counts more for chance creation).
4. Sum per phase, convert to a z-score against the league's distribution for that phase, then multiply by the rating scale.

**Rating scale [Data].** The engine's rating units relate to the strength template (see `06`) with a scale of **0.90**. That value was fitted so that a simulated league of template-strength teams, with AI teams picking their best-fitting style, reproduces real Premier League points-by-position.

## 4. Tuned parameters (prototype)

Tuned by `research/tune_engine.py` against real targets. Values in `research/out/engine_params.json`.

| Parameter | Value | Role |
|---|---|---|
| n_seq | 5.25 | Attacking sequences per team per 10 minutes |
| b1, b2, b3, bT | 1.30, 0.45, -0.85, -0.15 | Gate intercepts (logit): build-up, progression, creation, transition |
| k | 0.26 | Gate slope per rating unit |
| xg, q, xg_trans | 0.110, 0.43, 1.35 | Base goal probability per open-play shot, quality slope, transition chance multiplier |
| sp_n, sp_p, sp_xg | 0.83, 0.42, 0.078 | Set pieces per team per 10 minutes, shot probability, xG |
| home | 0.16 | Home edge |
| press_eff, hi_to, hi_to_press, beat_press | 0.55, 0.30, 0.07, 0.35 | Press suppression, base and press-driven high-turnover share, space behind a beaten press |
| compact, behind, line_counter | 1.63, 0.60, 0.40 | High line: midfield compression, exposure in behind (pace-dependent), counter danger |
| gap | 0.60 | Disconnected block (press high, line deep) |
| low_block, low_block_fit, narrow_vs_low | 0.40, 0.60, 0.30 | Deep block: base value, dependence on box defending and screen, extra pain for narrow attacks |
| dir_gain, dir_ret, dir_skip | 0.14, 0.45, 0.65 | Direct play: chance gain (pace-dependent), retention cost, share of the press bypassed |
| tempo_gain, tempo_ret, tempo_n | 0.18, 0.20, 0.25 | Tempo: unsettles a block (technique-dependent), retention cost, effect on sequence count |
| width_vol, width_q, narrow_prog | 0.30, 0.23, 0.20 | Wide: more chances, lower quality. Narrow: helps progression |
| cp_regain, cp_risk | 0.30, 0.47 | Counter-press regains, extra danger when bypassed |
| fit | 3.0 | How much a payoff depends on the relevant player profile |
| chem, fam | 1.0, 1.6 | Coordination penalty at zero chemistry / familiarity |
| inst | 0.40 | Situational instability per unit of distance from the normal style |
| commit_n, commit_x3, commit_risk | 0.25, 0.25, 0.50 | Situational commitment: attack volume, chance creation, counter risk |
| kill_game | 0.15 | How much a protecting team slows the game for both sides |
| state_shift | 0.15 | Natural game-state behaviour from half-time |
| fatigue, sub_relief | 0.35, 0.40 | Late-game fatigue, share of it removed by substitutions |
| bench_gap (per team) | 0.15 default | Substitutes' quality gap, rating units per player |
| rating_scale | 0.90 | Strength template units to engine rating units |

The slider payoffs (dir_gain, tempo_gain, width_q, hi_to_press, compact, cp_risk) were set by `research/balance_sliders.py`: for a squad with no profile tilt, both ends of each slider are worth the same within 0.7 points a season. Squad profile then decides which end is right. inst, kill_game and low_block_fit were set so that protecting a lead hurts an attacking, pressing squad and helps a solid defensive one (`06`, section 8).

## 5. Calibration targets the engine must pass

**[Data]** Targets from the last 10 Premier League seasons (2016-17 to 2025-26) unless noted. Prototype results in the right-hand column.

| Target | Real | Prototype |
|---|---|---|
| Shots per team per match | 12.7 | 12.7 |
| Goals per shot | 0.112 | 0.112 |
| Goals per match | 2.83 | 2.84 |
| Home goal multiplier | x1.20 (since 2021-22) to x1.27 (since 2010-11) | x1.23 |
| League draw rate | 23.2% (last 10), 24.8% (all 26 seasons) | 23.0% |
| Attacking strength: log-shots slope | 0.48 | 0.50 |
| Attacking strength: log-conversion slope | 0.55 | 0.51 |
| Season points by finishing position | see `06` | RMSE 1.5 points across the 20 positions |
| Champion's points | 90.8 (since 2015-16) | 87.2 |
| 20th place points | 20.6 (since 2015-16) | 23.9 |

The volume vs quality split is an important finding: in real data, about half of a strong team's goal advantage comes from **taking more shots** and half from **taking better shots**. The engine matches that, so a good attacking tactic can show up in either column.

## 6. Exploit search (the most important test)

A tactics game breaks the moment one setup is best for everyone. The prototype's `research/tactic_lab.py` does a 729-tactic grid search for three squad profiles. It found a dominant setup in three successive versions before the fourth passed, and v0.5 passes again after the situational and substitution changes (full log in `06`, section 6):
1. High press with a deep line was best for every squad (the disconnect penalty was too weak).
2. Slow, patient, wide play was best for every squad (directness and tempo had costs but no upsides).
3. Direct, fast, narrow play was best for two of three squads (the new upsides were too large).
4. After the automatic slider-balancing pass, each squad's best tactic is different and matches football logic.
5. v0.5: still passing, and the v0.4 residual (regroup best for everyone) is gone.

**[Design]** In production this becomes an automated test:
1. For each of several squad profiles (neutral, pace and press, technical, physical and aerial, young and raw), search the tactic space (grid, then random search or CMA-ES around the best).
2. **Fail** if the best tactic is the same (within tolerance) for every profile.
3. **Fail** if the best tactic beats par by more than about 8 points, or if the gap between the best and the median tactic is under about 3 points (tactics would not matter).
4. **Fail** if any extreme corner of the slider space (most sliders at 0 or 100) dominates the top 20.

## 7. Outputs for explanation

Each simulated match records, per team: sequences, build-up success %, progression %, final-third entries, shots, xG, big chances (xG over 0.3), high turnovers won and conceded, transition shots and xG conceded, set-piece xG, possession share estimate, late-game fatigue index. These drive the analytics screen and the insight lines.

## 8. Determinism and performance

- Seeded PRNG (for example xoshiro128** or mulberry32). Same seed, same tactic, same results. This makes seeds shareable and bugs reproducible.
- A full 380-match season is about 380 x 2 x 9 segments of a few binomial draws. That's trivial in TypeScript. Run it in a Web Worker so the UI never stutters.
- AI-vs-AI matches use the same engine as your matches. One engine, no special cases, so the table is consistent.

## 9. Known gaps in the prototype

- Ratings are given directly per phase. The player-to-phase pipeline (section 3) is designed but not prototyped. The TypeScript build must show that generated leagues land on the strength template and that every lab-derived test still passes with real players.
- Squad profiles are not yet value-balanced. At the same overall level and a neutral tactic, the pace-and-press squad earned 54.9 points, the neutral squad 51.2 and the technical squad 47.2. Par accounts for it (par uses the engine), so the board stays fair, but profile values should be pulled closer together.
- The tactical edge over the median tactic is +2.1 to +5.7 points with only 6 sliders at 3 levels. Roles, shapes, player selection and opponent variants will widen it. Target for v1: +3 to +6 points for a well-profiled squad, controlled mainly by `fit`.
- Rotation, fitness and progression are prototyped in separate labs (`research/rotation_lab.py`, `research/progression_model.py`) rather than inside the match engine. The TypeScript build joins them through the matchday loop.
- Opponent variants (up to 3 trained tactics) are designed but not prototyped.
- The table's extremes are slightly compressed: the simulated champion averages 87.2 points vs a real 90.8, and 20th place 23.9 vs 20.6. Widening the top and bottom of the strength template, or a slightly larger rating scale at the extremes, would close it.
