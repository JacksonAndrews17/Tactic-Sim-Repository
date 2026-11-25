# 01. Game design

Labels used in every doc: **[Data]** computed from real Premier League results in `research/`. **[Source]** taken from published research or official Football Manager material (see `sources.md`). **[Design]** our choice, tunable, not a fact about the real world.

## 1. The pitch

A browser management game for tactics nerds. You are handed a randomly generated squad (fictional players, randomised attributes) at a club in a realistic 20-team league. You design an in-possession and out-of-possession tactic, the season is simulated, and the board judges you against what your squad should achieve. Do better than expected and you get more years in the job. Do worse and the clock runs down.

The game is about one question: **can your tactical thinking get more out of a given squad than the squad's raw quality says it should?** Everything else (transfers, academy, chemistry) exists to keep that question fresh and realistic season after season.

What it deliberately is not: a full FM clone. No finances screen, no press conferences, no live match viewing, no individual player training schedules. Those are either abstracted (the board choice stands in for money) or cut.

## 2. Core loop

1. **New career.** A seed generates a league of 20 clubs. You get one of them (random, or pick a tier as a difficulty setting).
2. **Club brief.** Squad reveal, your tier, the board's target, and "par points" (what this squad should get with a sensible tactic).
3. **Pre-season.**
   - Set every player's playing-time role (Star player down to Emergency backup) and pick your favourite XI and bench order.
   - Build your tactic: in- and out-of-possession shapes, roles and sliders.
   - Set the in-game situation sliders (when leading, trailing or level, and from which minute).
   - Familiarity builds automatically through pre-season, so the tactic you start with is fully drilled. Details: `05-squad-management.md` and `02-tactics-system.md`.
4. **Simulate August to December.** Matchdays 1 to 19 run in one go. The engine picks each team from your roles (rotating by opponent strength, rest days and fitness), makes substitutions, applies your situational sliders, and develops players a little after every match. You get results, the table, match stats and a match visualiser.
5. **January checkpoint.** The sim pauses and random January activity happens instantly (fewer and smaller moves than summer). The board gives a mid-season mood. Then:
   - **Playing-time roles and situational sliders:** change freely, based on a performance review of the first half. They cost no familiarity, because the football being played is the same.
   - **The tactic itself:** change it if you like, but familiarity costs rise steeply with the size of the change.
   - **New signings** start with low chemistry and low familiarity.

   A justified fix (a tactic that clearly didn't suit the squad) still pays off. An overhaul for its own sake costs several points. Numbers in `06-calibration-and-data.md`.
6. **Simulate January to May.** Matchdays 20 to 38.
7. **Season review.** Final table, points vs par, the luck breakdown (actual points vs expected points from chances), a grade, and your new "years left".
8. **Summer.** Departures, random arrivals, academy intake, and one board upgrade you pick from five options. The board recalculates your tier and par for the new squad.
9. Repeat until sacked (or relegated, which ends the career).

**[Design]** The January pause is placed after matchday 19 because the real January window opens roughly halfway through the 38-game season. It keeps the "two halves" structure clean.

## 3. Expectations: tiers and par

Before each season the game ranks every squad's strength (1 = strongest of 20) using the same engine maths that plays the matches. Your rank sets your tier:

| Tier | Squad strength rank | Board's headline target |
|---|---|---|
| Title contenders | 1 to 2 | Finish top 2 |
| Top 6 | 3 to 6 | Finish top 6 |
| Upper midtable | 7 to 9 | Finish top 9 |
| Midtable | 10 to 14 | Finish top 14 |
| Struggle to survive | 15 to 20 | Stay up (17th or better) |

**Why the board can't simply judge on position. [Data]** We simulated 20,000 seasons with a league calibrated to real Premier League tables (see `06-calibration-and-data.md`). With a neutral tactic and no tactical edge at all:

| Tier | Chance of hitting the position target, by strength rank within the tier |
|---|---|
| Title contenders | rank 1: 87%, rank 2: 71% |
| Top 6 | rank 3: 95%, rank 4: 85%, rank 5: 70%, rank 6: 54% |
| Upper midtable | rank 7: 78%, rank 8: 62%, rank 9: 50% |
| Midtable | rank 10: 88%, rank 11: 81%, rank 12: 75%, rank 13: 69%, rank 14: 59% |
| Survival | rank 15: 84%, rank 16: 80%, rank 17: 72%, rank 18: 51%, rank 19: 34%, rank 20: 8% |

A position target is wildly unfair inside a tier: the 20th-best squad stays up only 8% of the time even when managed perfectly averagely. Also, luck alone moves a team's season total by about **7.3 points (1 standard deviation)** with strength held fixed **[Data]**. So the board judges you mainly on **points vs par**, and uses the tier label for flavour and for a few hard rules.

This mirrors how real boards behave. Research on Dutch and English football finds that the chance of a manager being replaced rises when results fall short of expectations derived from bookmaker odds **[Source]**, and the Premier League's wage structure behaves like "three mini-leagues" (top six, middle seven, bottom seven), with only two clubs finishing outside their own mini-league in 2016-17 **[Source: University of Salford analysis, 2017]**. Our five tiers subdivide that structure.

### Par points

**[Design]** Par = the expected points of your squad with the best-fitting preset tactic (the same way the AI picks its tactics) at full familiarity, simulated against the actual league you're in. Par is computed once in pre-season and recomputed for the second half after January (so January signings and departures move par too, but your own tactic choices never do). Using the AI's own method for par means "beating par" literally means "out-managing the AI with this squad".

### Performance score

`Z = (points - par) / 7.3` **[Design, using the Data luck figure]**

## 4. Job security: "years left"

**[Design]** You start with **3 years left**. After each season: `years_left = min(5, years_left - 1 + award)`. At 0 you are sacked.

| Grade | Condition | Award | Net change |
|---|---|---|---|
| Outstanding | Z at least +1.5 | +2 | +1 |
| Exceeded | Z from +0.5 to +1.5 | +1, plus a 6th board option next summer | 0 |
| Met | Z from -0.25 to +0.5 | +1 | 0 |
| Below | Z from -1.0 to -0.25 | 0 | -1 |
| Failed | Z below -1.0 | -1 | -2 |

Hard rules on top:
- Relegation ends the career, whatever Z says (the league is the only league).
- Winning the league is at least "Exceeded".
- January: if the half-season Z is below -2.0 **and** you are in the bottom three, you are sacked mid-season. Otherwise the board gives a mood line (pleased, content, concerned, ultimatum).

**How this plays out. [Data from simulating the rule]**

| Your average edge over par | Median career | Sacked within 2 seasons | Lasting 10+ seasons |
|---|---|---|---|
| -3 points a season | 4 seasons | 23% | 3% |
| Exactly par | 6 seasons | 10% | 20% |
| +3 points a season | 11 seasons | 4% | 58% |
| +5 points a season | 30 seasons | 2% | 82% |

That is the feel we want: an average manager has a normal-looking career, a genuinely good tactician can build a dynasty, and luck can still bite anyone early. Other rules we tested were either far too lenient (par play lasting about 20 seasons) or too punishing.

**Career score** (for the end screen and a future leaderboard): seasons survived, trophies, and the sum of Z across seasons. Seeds are shareable so friends can play the same starting squad and compare.

## 5. Squad change, every season

Full rules in `04-players-and-squads.md`. Summary:

**Summer (big window).** Contract expiries, retirements, players poached by bigger clubs, a few random sales, a handful of random signings, academy intake, and one board upgrade you choose.

**January (small window).** Usually zero to two moves for your club, squad-level quality, no blockbusters. Happens instantly at the checkpoint.

Every window respects the 25-man cap. If moves take you over, you choose who to release or loan.

**Realism anchors. [Source]**
- January is far quieter than summer. Premier League clubs spent about £100m in January 2024 against roughly £2.4bn the previous summer (Deloitte via ESPN, Sky). Even January 2023, the record-spending winter window, saw 64 senior signings across 20 clubs, about three per club (Premier League).
- Premier League squads are among the most stable in Europe: early in 2019-20, players signed that summer had played only about 16% of league minutes (CIES Football Observatory).
- Academies rarely produce first-team players. Official Premier League figures reported by the i newspaper: 97% of former elite academy players aged 21 to 26 never made a single Premier League appearance.

**Quality guardrails. [Design]**
- Random signings are drawn from your club's market band, which is set by your tier. A midtable club does not sign a superstar.
- Rare "coup" signings (about 3% of signings) can come from one band above, never two.
- Academy graduates are clearly labelled ACADEMY. Almost all arrive as prospects, not starters. A generational talent is a rare event (about 0.5% of club-seasons), flagged with its own notification.

### The board upgrade (one pick per summer)

Each summer the board offers **5 options drawn at random from a pool**, scaled to your tier. You pick one. Exceeding expectations adds a 6th option. Example pool **[Design]**:

| Option | Effect |
|---|---|
| Marquee signing | You choose the position. Quality at the top of your club's band. |
| Two squad signings | You choose two positions. Starter-level for your club. |
| Keep your star | Blocks the departure of one player this summer. |
| Youth investment | Better academy intake for the next 3 seasons, plus one extra prospect now. |
| Elite coaching staff | Familiarity and chemistry build 25% faster; young players develop faster. |
| Sports science | Fewer injuries; pressing and tempo fatigue reduced. |
| Targeted scouting | This summer's random signings are weighted toward your weakest positions for your tactic. |
| Board patience | +1 year left. |
| Loan market access | Two young loanees with high potential for one season. |

The random draw matters: you don't always get what you want, so you plan around what is offered, which is the realistic part.

## 6. AI clubs

- 19 AI clubs, spread like the real league: a few strong clubs, a big middle, a weak bottom. Strengths come from the rank template fitted to real seasons **[Data]**.
- Each AI club picks the preset tactical style that best fits its squad profile, the same way par is calculated **[Design]**.
- AI chemistry is randomised each season (around 0.85 on a 0 to 1 scale, SD 0.06) so there are mild surprises without chaos **[Design]**. The calibrated tables already include that noise.
- Clubs evolve over a career: next season's strength is about 0.85 times this season's (relative to the league average), with a random shock of SD about 0.30 **[Data]**. Big clubs mostly stay big, but not always.
- Three AI clubs are relegated each season and replaced by promoted clubs. Real promoted sides start at roughly -0.44 net strength, between 15th and 18th best **[Data]**.

## 7. What a tactics nerd gets to see

The game lives or dies on feedback. After each half-season you see:
- Results with xG for and against in each match.
- Phase stats vs league average: build-up success, progression, chances created, high turnovers won and conceded, transition shots conceded, set-piece xG, late-game fatigue.
- Plain-language insight lines generated from the stats, for example "You conceded 31% of your xG from counter-attacks after losing the ball high. Your rest defence is thin for that press."
- Points vs expected points from chances, so you can separate bad tactics from bad finishing luck.

## 8. Decisions

Settled:
1. **Cups and Europe:** out. The game is a 38-game league season.
2. **In-season control:** in-game situation sliders (lead, trail, level, each with a start minute), set before the season and adjustable in January at no familiarity cost.
3. **January:** real benefits (fixing a misfit tactic, new signings, role changes) and harsher, convex costs for big tactical overhauls.
4. **Squad size:** max 25 (11 starters, 10 substitutes, 4 reserves), with 9 named substitutes and up to 5 substitutions on matchday.
5. **Playing-time roles** with rotation by opponent strength and fitness, and continuous player progression.

Defaults chosen (changeable later, logged in `DEVIATIONS.md` if the build differs):
1. **Pre-season friendlies:** none in v1. The tactic readout and the in-game situations readout give feedback without allowing brute-force testing.
2. **Club identity:** generated club names and colours, no real clubs.
3. **Difficulty:** random tier by default, with an option to pick a tier.
