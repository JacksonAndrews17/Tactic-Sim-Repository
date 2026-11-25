# 05. Calibration and data

Everything here was computed by the scripts in `research/` from 26 Premier League seasons (2000-01 to 2025-26, 9,880 matches, football-data.co.uk results with shots). Labels: **[Data]** computed, **[Inference]** our reading of a computed result, **[Design]** our choice.

Full generated outputs: `research/out/calibration_report.md` (real data), `research/out/engine_validation.json` (engine vs real), `research/out/tactic_lab.md` (tactics lab).

## 1. Match-level targets [Data]

| Metric | All 26 seasons | Last 10 (2016-17 on) |
|---|---|---|
| Goals per match | 2.72 | 2.83 |
| Home win / draw / away win | 45.7% / 24.8% / 29.5% | 44.6% / 23.2% / 32.1% |
| Shots per team per match | 12.2 | 12.7 |
| Goals per shot | 0.111 | 0.112 |
| 0-0 draws | 7.4% | 6.1% |
| Matches with 5+ goals | 13.8% | 15.4% |

**Home advantage** (multiplier on the home side's goals, from the team-strength fit):
- x1.27 from 2010-11 on (excluding 2020-21)
- x1.20 since 2021-22
- x1.01 in 2020-21, the season played without crowds

So most of home advantage is the crowd.

**[Inference]** Shots on target per team fall from about 5.3 (all seasons) to 4.4 (last 10) while shots and goals barely move. That looks like a recording change in the source data rather than football changing, so the engine is calibrated on shots and goals, not shots on target.

## 2. Points by finishing position [Data]

The shape every simulated league must reproduce. Points earned on the pitch (no deductions).

| Pos | Mean (26 seasons) | SD | Min | Max | Mean since 2015-16 |
|---|---|---|---|---|---|
| 1 | 88.8 | 5.4 | 80 | 100 | 90.8 |
| 2 | 81.5 | 6.5 | 70 | 97 | 82.5 |
| 3 | 74.5 | 5.0 | 66 | 83 | 73.2 |
| 4 | 69.4 | 4.3 | 60 | 79 | 69.5 |
| 5 | 65.5 | 4.4 | 56 | 75 | 67.0 |
| 6 | 62.0 | 3.5 | 56 | 69 | 62.8 |
| 7 | 58.1 | 3.6 | 53 | 65 | 59.2 |
| 8 | 54.4 | 4.3 | 46 | 61 | 55.6 |
| 9 | 52.0 | 3.3 | 46 | 59 | 52.7 |
| 10 | 49.9 | 3.4 | 44 | 59 | 51.3 |
| 11 | 48.0 | 3.0 | 44 | 55 | 49.2 |
| 12 | 46.5 | 2.5 | 42 | 53 | 47.3 |
| 13 | 44.6 | 2.4 | 40 | 49 | 45.2 |
| 14 | 43.1 | 2.6 | 38 | 48 | 43.5 |
| 15 | 41.7 | 2.3 | 38 | 47 | 41.7 |
| 16 | 39.7 | 2.4 | 36 | 45 | 40.0 |
| 17 | 37.9 | 2.4 | 34 | 44 | 37.6 |
| 18 | 34.2 | 3.8 | 25 | 42 | 32.6 |
| 19 | 30.1 | 4.4 | 22 | 39 | 27.5 |
| 20 | 23.9 | 6.6 | 11 | 33 | 20.6 |

## 3. Team strength model [Data]

Method: for each season, a Poisson model `log(goals) = baseline + home + attack(team) - defence(opponent)` fitted by maximum likelihood. Net strength = attack + defence. Strengths are sorted within each season and averaged by rank across the 16 seasons from 2010-11, giving a **strength template**. We then tested whether that template, simulated with fresh luck, reproduces real tables. It does: the best shrink factor is 1.02 (effectively none) and the RMSE vs real mean points by position is 1.2 points.

| Rank | Net strength | Expected pts | Rank | Net strength | Expected pts |
|---|---|---|---|---|---|
| 1 | +1.00 | 85.4 | 11 | -0.11 | 48.8 |
| 2 | +0.86 | 81.2 | 12 | -0.15 | 47.3 |
| 3 | +0.62 | 73.5 | 13 | -0.20 | 45.9 |
| 4 | +0.49 | 69.2 | 14 | -0.25 | 43.9 |
| 5 | +0.37 | 65.1 | 15 | -0.32 | 41.8 |
| 6 | +0.28 | 62.0 | 16 | -0.36 | 40.6 |
| 7 | +0.19 | 59.1 | 17 | -0.42 | 38.7 |
| 8 | +0.08 | 55.5 | 18 | -0.54 | 34.9 |
| 9 | +0.02 | 53.1 | 19 | -0.64 | 31.9 |
| 10 | -0.04 | 51.2 | 20 | -0.88 | 25.2 |

Key numbers:
- **Luck:** a team's season points vary by **7.3 points (1 SD)** with strength held fixed. This is the denominator of the board's performance score.
- **Split-half reliability:** points per game in the first 190 matches vs the last 190 correlate at r = 0.69. A half-season tells you a lot, but not everything (relevant for the January board mood).
- **Value of strength:** +0.1 net strength is worth about 3.4 points a season for a midtable side.
- **Volume vs quality:** attacking strength shows up about half as more shots (log-shots slope 0.48) and half as better shots (log-conversion slope 0.55). Defensive strength leans slightly more to conceding fewer shots (0.60) than worse ones (0.44).
- **Draws:** independent Poisson goals predict 23.2% draws vs a real 24.8%. The best Dixon-Coles correction is rho = -0.045. Our engine reaches realistic draw rates through score effects instead.
- **Club persistence:** next season's net strength is about 0.85 x this season's, with a residual SD of 0.30 (425 club-season pairs).
- **Promoted clubs:** first-season net strength averages -0.44 (SD 0.32, 75 clubs).
- **Shot volume range:** team shots per game run from 9.5 to 17.1 (5th to 95th percentile).

## 4. How often does squad rank N reach each finish? [Data]

Simulated from the template, 20,000 seasons, neutral management. This is why the board judges on points vs par rather than position alone.

| Rank | Win league | Top 4 | Top 6 | Top 10 | Bottom 3 |
|---|---|---|---|---|---|
| 1 | 60.0% | 99.0% | 100.0% | 100.0% | 0.0% |
| 2 | 30.1% | 95.9% | 99.5% | 100.0% | 0.0% |
| 3 | 6.4% | 76.8% | 94.6% | 99.8% | 0.0% |
| 4 | 2.3% | 55.3% | 85.1% | 99.0% | 0.0% |
| 5 | 0.9% | 32.0% | 70.1% | 96.6% | 0.0% |
| 6 | 0.2% | 19.4% | 53.6% | 92.4% | 0.0% |
| 7 | 0.1% | 10.9% | 38.2% | 85.6% | 0.1% |
| 8 | 0.0% | 4.8% | 21.3% | 72.8% | 0.4% |
| 9 | 0.0% | 2.5% | 13.9% | 61.9% | 1.0% |
| 10 | 0.0% | 1.7% | 9.4% | 51.6% | 1.5% |
| 11 | 0.0% | 0.8% | 5.5% | 38.4% | 3.3% |
| 12 | 0.0% | 0.4% | 3.8% | 31.4% | 5.1% |
| 13 | 0.0% | 0.2% | 2.3% | 25.1% | 6.3% |
| 14 | 0.0% | 0.1% | 1.4% | 17.2% | 10.5% |
| 15 | 0.0% | 0.1% | 0.6% | 11.7% | 16.1% |
| 16 | 0.0% | 0.0% | 0.4% | 8.7% | 20.1% |
| 17 | 0.0% | 0.0% | 0.2% | 5.4% | 28.2% |
| 18 | 0.0% | 0.0% | 0.0% | 1.8% | 49.0% |
| 19 | 0.0% | 0.0% | 0.0% | 0.6% | 66.2% |
| 20 | 0.0% | 0.0% | 0.0% | 0.0% | 92.1% |

## 5. Engine validation [Data]

The prototype phase engine v0.5 (`research/engine_prototype.py`), tuned by `research/tune_engine.py`, against the targets above:

| Check | Real | Engine v0.5 |
|---|---|---|
| Shots per team | 12.7 | 12.7 |
| Goals per shot | 0.112 | 0.112 |
| Goals per match | 2.83 | 2.84 |
| Home goal multiplier | 1.20 to 1.27 | 1.23 |
| League draw rate | 23.2% (last 10) | 23.0% |
| Log-shots / log-conversion slope | 0.48 / 0.55 | 0.50 / 0.51 |
| Points by position, RMSE (20 positions) | | 1.5 points |
| 1st / 6th / 10th / 17th / 20th | 90.8 / 62.8 / 51.3 / 37.6 / 20.6 | 87.2 / 62.6 / 51.8 / 36.4 / 23.9 |

The league used for validation has AI clubs picking their best-fitting preset style (with that style's situational defaults), randomised profile tilts and chemistry, exactly as the game would. `research/out/parity_fixtures.json` holds 12 fully specified matchups with the engine's expected outcomes, for the TypeScript parity test.

## 6. Tactics lab: iteration log [Data]

`research/tactic_lab.py` searches 729 tactics (6 sliders x 3 levels) for a midtable squad with three profiles (neutral, pace and press, technical but slow) over a full season against the AI league.

| Version | What the search found | Fix |
|---|---|---|
| v0.1 | High press + deep line best for every profile. January changes cost under 0.5 points | Disconnect penalty, profile-dependent payoffs, stronger familiarity |
| v0.2 | OOP now varied by profile, but slow + patient + wide best for every profile | Directness and tempo only had costs; added their upsides |
| v0.3 | Direct + fast + narrow best for two of three profiles (overcorrected) | Automatic slider balancing: for a neutral squad, both ends of each slider worth the same |
| v0.4 | Each profile has a different best tactic that matches football logic | Passed |
| v0.5 | Rebuilt around 10-minute segments, situational sliders, substitutions and the deep-block fit; sliders re-balanced (all within 0.7 points) | See below |

Records of earlier versions: `research/out/tactic_lab_v02.md`, `tactic_lab_v03.md`, `tactic_lab_v04.md`.

### Final results (v0.5)

Best tactic per profile (directness, tempo, width, press height, line height, counter-press; 0.15 low, 0.5 mid, 0.85 high):

| Squad profile | Best tactic | Best | Neutral tactic | Median tactic | Worst |
|---|---|---|---|---|---|
| Neutral | direct, mid tempo, narrow, mid press, mid line, regroup | 51.3 | 51.2 | 49.2 | 44.5 |
| Pace and press | direct, fast, narrow, high press, high line, mid counter-press | 59.8 | 54.9 | 54.1 | 46.2 |
| Technical, slow | patient, fast, mid width, mid press, mid line, counter-press | 48.9 | 47.2 | 44.0 | 36.5 |

Mechanic checks (expected points, same midtable squad):

| Setup | Neutral | Pace and press | Technical, slow |
|---|---|---|---|
| High press + high line | 50.4 | 58.0 | 43.9 |
| High press + deep line (disconnected) | 45.9 | 49.8 | 42.3 |
| Low block counter | 49.0 | 53.5 | 44.2 |
| Patient possession | 51.1 | 55.4 | 47.5 |
| Direct, high line | 49.5 | 58.5 | 40.9 |

Archetypes (the AI's preset styles), expected points: Gegenpress is the pace squad's best style (57.0) and Control possession the technical squad's (47.1). Full table in `research/out/tactic_lab.md`.

**[Inference]** What this shows:
- **Fit matters.** The same "direct, high line" setup is worth 58.5 points to the pacey squad and 40.9 to the technical one.
- **No dominant setup.** Each profile's best tactic is different, and the v0.4 residual (regroup best for everyone) is gone.
- **The upside is real but bounded:** +2.1 to +5.7 points over the median tactic. A neutral squad gains almost nothing over a neutral tactic, which is the balance working as designed. Profiled squads gain +1.7 to +4.9. Section 4 of `01` shows what +3 points a season does to a career.
- **The disconnected block is punished** for every profile (45.9 vs 50.4 for the neutral squad, 49.8 vs 58.0 for the pace squad).
- **Exploit criteria pass:** no profile's best beats its par style by more than 8 points (the pace squad's best is +2.8 over Gegenpress).
- **Residual:** profiles are not value-balanced at the same overall (with a neutral tactic: pace 54.9, neutral 51.2, technical 47.2). Par absorbs this, so the board stays fair, but squad generation should pull profile values closer together.

## 7. January lab v2 [Data]

`research/january_lab.py`. Changes made at the January checkpoint, with familiarity after a change of distance d set to `max(0.20, 0.95 - (0.30 d + 0.55 d^2))` and recovering with a time constant of 10 matches. 2,500 seasons per scenario with common random numbers. The figure is points gained (+) or lost (-) over the remaining 19 games vs keeping the first-half setup.

| Scenario | Start familiarity | Points over the run-in |
|---|---|---|
| Change at distance 0.10, new system otherwise identical | 0.91 | -0.16 |
| Distance 0.25 | 0.84 | -0.46 |
| Distance 0.50 | 0.66 | -1.38 |
| Distance 0.75 | 0.42 | -2.57 |
| Distance 1.00 (full overhaul) | 0.20 | -3.30 |
| Fix a misfit (technical squad: direct high line to its best fit), distance 0.25 | 0.84 | **+2.79** |
| Fix a misfit, distance 0.50 | 0.66 | **+2.04** |
| Fix a misfit with no familiarity cost (upper bound) | 0.95 | +3.35 |
| Misuse (pace squad abandons its best fit for patient possession), distance 0.6 | 0.57 | **-3.73** |
| Two new starters slotted into the existing system | 0.85 | -0.99 |
| Two new starters plus a full overhaul | 0.20 | -3.75 |

**[Inference]**
- **The punishment is harsher and steeper.** A full overhaul now costs 3.3 points over the run-in, up from 1.8 in v0.4. A few slider nudges cost almost nothing.
- **January still has real upsides.** Fixing a tactic that clearly doesn't suit the squad is worth +2.0 to +2.8 points even after the familiarity hit. The more surgical the fix, the more of the benefit you keep.
- **Misuse is punished twice:** once through familiarity, and once because the new system fits worse.
- **Situational sliders and playing-time roles are not part of the tactic distance** and cost nothing to change.

## 8. Situational sliders lab [Data]

`research/situational_lab.py`. Two midtable squads at the same overall level, each with its natural base tactic, 800 seasons per setting, sliders active from 70 minutes.

| Squad | Lead setting | Points | Leads at 70 minutes turned into wins | xG conceded after 70 minutes per match |
|---|---|---|---|---|
| Attack and press | Protect (-1.0) | 53.1 | 83.8% | 0.390 |
| Attack and press | Lean protect (-0.5) | 54.0 | 85.0% | 0.394 |
| Attack and press | Keep playing (0) | **54.3** | **86.7%** | 0.385 |
| Attack and press | Push for more (+0.5) | 54.1 | 85.0% | 0.413 |
| Solid defence | Protect (-1.0) | 51.6 | **87.8%** | 0.295 |
| Solid defence | Lean protect (-0.5) | **51.8** | 87.5% | 0.301 |
| Solid defence | Keep playing (0) | 51.3 | 86.6% | 0.308 |
| Solid defence | Push for more (+0.5) | 50.4 | 83.4% | 0.345 |

When trailing, all-out attack vs staying patient: about +0.8 points for attack and press, about 0 for solid defence.

How it got here: in the first version, protecting was never better for anyone (a dead option). Two changes fixed that:
1. Game management: protecting slows the whole game.
2. Target shapes instead of fixed shifts, so instability depends on how far a team is pulled from its own style.

## 9. Rotation, fitness and injuries lab [Data]

`research/rotation_lab.py`. Full table in `05-squad-management.md` section 4.
- Role-based rotation is roughly points-neutral against never rotating (-0.2 neutral load, +0.1 high-press load), with 1 to 2 fewer match injuries.
- Heavy rotation costs 1.5 to 2.3 points.
- A high-press workload costs about 2.5 points through fatigue alone.

The first version had condition recovering too fast (average XI condition about 99), so rotation was pure cost. Slower recovery and fatigue-aware rotation fixed it.

## 10. Progression model [Data]

`research/progression_model.py`. Full table in `05-squad-management.md` section 5.
- Peak ages: overall 27, physical 25, technical 27, mental 31.
- From 18 to 21: +10.2 overall with 70% of minutes vs +5.6 with 10%.
- A 29-year-old regular in a well-fitting system: -0.2 over three seasons (46% improve), vs -3.2 without the fit (9% improve).

## 11. Job security rule [Data from simulating the rule]

See `01-game-design.md` section 4. With par play the median career is 6 seasons; +3 points a season gives 11; -3 gives 4.

## 12. Limits of this analysis

- Team strengths are fitted on goals, not xG (the free data has no xG). Goals are noisier, but the strength template still reproduces real tables.
- One league, one era of data (2000-01 to 2025-26). The game's league is a stylised Premier League, not a replica.
- The labs use phase ratings directly. The player-to-phase pipeline is designed (`03`, section 3) but not prototyped, so the TypeScript build must re-run every lab-derived test once real players drive the ratings.
- The prototype grid has 6 sliders at 3 levels. The full game has more levers, so the exploit search must be rerun as features are added.
- The rotation lab uses a simplified squad (one backup and one emergency option per slot) rather than full players.
