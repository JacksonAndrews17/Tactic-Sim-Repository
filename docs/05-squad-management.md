# 05. Squad management: roles, rotation, fitness, progression

Labels: **[Data]** from our analysis, **[Source]** published research or official rules, **[Design]** our choice.

Reference implementations: `research/rotation_lab.py` (selection, condition, injuries) and `research/progression_model.py` (development). Results in `research/out/rotation_lab.md` and `research/out/progression_model.md`.

## 1. Squad structure

**[Design]** Maximum 25 registered first-team players:
- **11 starters:** your favourite XI.
- **10 substitutes:** the rotation and bench group.
- **4 reserves:** cover that rarely plays.

Plus:
- At least 2 goalkeepers in the 25.
- Academy players sit outside the 25 until promoted, and promotion needs a free slot.
- When summer or January moves take you over 25, you choose who to release or loan (the game suggests the lowest-value player).

**Matchday [Source].** Premier League clubs can name nine substitutes and make up to five substitutions, in three in-game windows plus half-time. The engine follows that: 11 start, 9 of the 10 substitutes are named (the game picks the 9 that cover the most positions, then the best), and up to 5 come on.

## 2. Playing-time roles

Set for every player before the season, and adjustable in January (and each summer) based on performance. Changing a role costs no familiarity and no chemistry. A big demotion (for example Star player to Squad player) dents that player's morale for a few matches (section 6). Young players do not have to be Breakthrough prospects.

| Role | Intended use | Typical share of league starts (when fit) | Rotation behaviour |
|---|---|---|---|
| Star player | Plays every match he is fit for | 90% or more | Rested only when condition is very low (below 60) or in the most congested weeks |
| Important player | Core starter | 80 to 90% | Occasional rest in congested weeks (below 68) |
| Regular starter | Starts most matches | 60 to 75% | Rotated against weaker opponents and in congested weeks (below 74) |
| Squad player | Rotation option | 25 to 40% plus sub appearances | Rotates in regularly (below 78) |
| Breakthrough prospect | Young player being developed | 15 to 30% plus sub appearances | Rotates in; minutes protected from overload; development bonus from minutes |
| Fringe player | Depth | 5 to 15% | Late sub appearances, starts only when needed |
| Emergency backup | Last resort | 0 to 5% | Plays only when others are unavailable |

The numbers in brackets are the forced-rest condition thresholds.

## 3. Match selection (every matchday, automatic)

The season simulates without pauses except January, so the engine picks the team each week using your settings:

1. **Start** from the favourite XI (slot by slot) and the bench order.
2. **Unavailable** (injured) players are replaced by the best available player for that slot by role suitability: substitutes first, then reserves.
3. **Forced rest:** a player whose condition is below his role's threshold is rested.
4. **Planned rotation:**
   `rest chance = min(0.9, [base(role) x (1 - 0.6 x importance) + congestion(role) if rest days <= 4] x (0.5 + max(0, 100 - condition)/20))`
   - Importance runs from 1 for the strongest opponent to 0 for the weakest, so strength of schedule matters: you rotate against weaker sides and field your best against stronger ones.
   - The last factor aims rotation at tired players: a fully fresh player rotates at half the rate, a player at 80 condition at 1.5 times.
   - A replacement must have condition of at least 80.

   | Role | Base | Congestion add |
   |---|---|---|
   | Star | 0.00 | 0.05 |
   | Important | 0.03 | 0.15 |
   | Regular starter | 0.12 | 0.30 |
   | Squad | 0.45 | 0.35 |
   | Breakthrough prospect | 0.50 | 0.35 |

5. **Minutes correction:** if a player is well below his role's target share by mid-season, his chance of rotating in rises, so a role means something. The correction only pushes minutes up; it never benches an XI player to hit a band. A Squad player you put in your favourite XI is rotated more than a Star, but still starts most matches.
6. **Bench:** 9 named, covering each position group first, then by quality.
7. **In-match substitutions:** up to 5 from 60 minutes. Tired players go first (condition below 85), like for like by role, plus any changes your situational sliders imply. Fresh legs cut late fatigue, but the bench's quality gap lowers the team's rating for the minutes they play. Bench depth therefore matters in every match, not only for injuries.

## 4. Fitness, calendar and injuries

### Condition (0 to 100) [Design]
- Drops after a match: `minutes/90 x (24 + 12 x tactical load) x (1.25 - stamina/40)`. That is about 22 for a full match at neutral load with average stamina, and about 26 in a high-press system.
- Tactical load comes from press height, tempo and counter-press, so a high-press system tires players faster.
- Recovers per rest day: `3.0 x sqrt(stamina/14)`, a little slower over 30, capped at 100. A week's rest restores almost anyone. Three days does not, so three matches in a week push regular starters into the 70s.
- **Performance effect is small on purpose:** `-0.35 x max(0, 95 - condition)/100` per player. **[Source]** A study of a top-level club found physical output was not significantly affected by playing two matches a week, while injury rates were far higher (25.6 vs 4.1 injuries per 1000 hours).

### Calendar [Design]
38 rounds from mid-August to late May:
- Mostly weekly.
- Three autumn international breaks and one in March (14-day gaps).
- A December midweek round.
- The festive run: Boxing Day, then about 3 days, then about 3 days.
- Two later midweek rounds.

That gives 8 matches on 4 or fewer days' rest. Without Europe or cups, rotation matters a little, mostly through injuries and the festive period. That matches the brief: it should matter some.

### Injuries
- **[Source]** The UEFA injury study recorded 27.5 injuries per 1000 match hours and 4.1 per 1000 training hours (8.0 overall). With the typical 254 hours of exposure a season, that is about 2 injuries per player per season, most of them short.
- **[Source]** Congestion raises risk. A large review cited by Howle et al. reports injury rates 21% higher when fewer than 3 days separate matches, compared with more than 6.
- **[Design]** Match injury chance per 90 minutes is `0.04 x (1 + 3 x max(0, 85 - condition)/100) x (1.3 if rest days <= 4)`, plus a training injury chance of about 1.2% per player per week. Severity: 35% minor (about 4 days), 40% moderate (about 2 weeks), 20% serious (about 6 weeks), 5% long-term (about 4 months). Sports science (a board option) cuts the base rates by 30%.

### What the rotation lab shows [Data]

`research/rotation_lab.py`: a midtable squad, 400 replays of selection, condition and injuries per policy, points from the engine. The engine tactic is the same in every row, so the differences come only from selection, fatigue and injuries.

| Policy | Tactical load | Points | Match injuries per season | Average XI condition | Starts by starters / backups / emergency |
|---|---|---|---|---|---|
| Never rotate (all Star player) | Neutral | 47.5 | 19.0 | 91.4 | 88% / 11% / 1% |
| Role-based (2 Star, 4 Important, 5 Regular starter) | Neutral | 47.3 | 18.0 | 94.8 | 83% / 16% / 1% |
| Heavy rotation (all Squad player) | Neutral | 45.2 | 17.9 | 97.7 | 68% / 30% / 2% |
| Never rotate | High press | 45.0 | 20.5 | 85.3 | 83% / 15% / 1% |
| Role-based | High press | 45.1 | 18.6 | 90.1 | 79% / 20% / 2% |
| Heavy rotation | High press | 43.6 | 18.1 | 95.1 | 63% / 35% / 2% |

**[Inference]**
- **Sensible rotation is roughly points-neutral and keeps the squad healthier.** Role-based rotation matches never rotating (-0.2 points with a neutral system, +0.1 with a high press), with 1 to 2 fewer match injuries and a fresher XI.
- **Over-rotating costs real points** (1.5 to 2.3 a season), because the backups are worse.
- **A high-press system's physical load costs about 2.5 points a season through fatigue alone.** That price is paid against its tactical benefits, and rotation claws a little of it back.

This is the "matters some" level the brief asked for. With no cups or Europe, fixture congestion is mild, so rotation should not decide seasons on its own.

## 5. Player progression (continuous, not yearly jumps)

**[Design]** Every player's attributes change a little on **every matchday and every off-season week** (52 ticks a year). The engine recomputes phase ratings from current attributes before each match. So a youngster who is improving genuinely makes your build-up better in March than in August, and an ageing striker's pace fades gradually.

Per attribute group (physical, technical, mental), per tick:

`change = (growth or decline from age curve x modifiers + performance + system fit + breakout + shock) / 52 + small weekly noise`

- **Age curve:** yearly drift by age for each group.
  - Physical grows until about 24 and declines from about 27.
  - Technical grows until about 26.
  - Mental keeps improving into the early thirties.
  - Goalkeepers use the technical curve shifted two years later.
- **Potential:** growth slows as current ability nears the hidden ceiling.
- **Minutes:** under 24, growth scales with minutes (0.35 at no minutes, full at half the season's minutes or more). Over 24, playing regularly also slows decline slightly.
- **Performance:** a rolling average match rating above 6.75 adds growth (technical and mental only, for players getting at least a quarter of the minutes). Below 6.75 it subtracts.
- **System fit (late bloom):** a player aged 27 or older who plays regularly (60% or more of minutes) in a role that suits him (4 stars or better) and rates 7.0 or better gets a small technical and mental boost. It starts after half a season and lasts up to three seasons, capped at +1 attribute point per group. This is the "you started getting the best out of an older player" effect: real, small, and nowhere near youth growth.
- **Variation:**
  - Each season a random development shock per group (SD 0.35 points a year).
  - About 5% of under-24s have a breakout season.
  - About 8% of under-23s stagnate (their ceiling drops).
  - 6% of players are hidden late developers whose technical and mental curves run two years later.
- **Coaching:** the Elite coaching staff board option multiplies growth by 1.15.

### What the progression model shows [Data]

`research/progression_model.py`: 6,000 simulated outfield players from age 17 to 37, 52 ticks a year. Overall is on a 0 to 100 scale.

- **Peak ages:** overall 27, physical 25, technical 27, mental 31. **[Source]** The research puts the overall peak at 25 to 27 and physical peaks at about 25 to 26.
- **Minutes matter for youngsters:** from 18 to 21, players with 10% of minutes gain +5.6 overall, while players with 70% gain +10.2.
- **Late bloom is real but small:** a 29-year-old regular in a system that suits him changes by -0.2 over three seasons (46% improve), against -3.2 without that fit (9% improve).

| Age band | Mean change per season | Share improving by more than 0.5 |
|---|---|---|
| 17 to 20 | +2.20 | 83% |
| 21 to 24 | +0.93 | 59% |
| 25 to 28 | -0.09 | 33% |
| 29 to 31 | -1.31 | 9% |
| 32 to 35 | -3.29 | 1% |

## 6. Morale (light)

**[Design]** One value per player from -1 to +1. Missing a role's target share by a lot, or a big role demotion, pushes it down. Playing well and winning push it up. It only affects consistency (match-to-match variance) and, when very low, the chance of a transfer request in the summer. It never changes a player's ability.

## 7. Player match ratings

**[Design]** The engine is team-level, so player events are attributed by contribution:
- Shots and goals go to finishers in proportion to their finishing contribution.
- Chances and assists go to creators in proportion to chance creation.
- High turnovers won go to pressers.
- Goals and big chances conceded are charged to the defenders and keeper behind the phase that failed (box defence, rest defence).

`rating = 6.0 + credits - debits + noise (SD 0.4)`, clipped to 4.0 to 10.0. Tune so the league mean is about 6.7 and the SD about 0.7.

Ratings feed progression (section 5), morale (section 6), the January review table and the season review.
