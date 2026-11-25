# 04. Players and squads

Labels: **[Data]** from our analysis, **[Source]** published research or official figures, **[Design]** our choice.

## 1. Player model

### Attributes (1 to 20, FM-style)

**[Design]** Familiar to the audience, coarse enough to read at a glance.

- **Technical:** Passing, First touch, Dribbling, Crossing, Finishing, Long shots, Heading, Tackling, Marking, Set pieces.
- **Mental:** Vision, Decisions, Composure, Anticipation, Positioning, Off the ball, Work rate, Teamwork, Aggression, Concentration, Leadership.
- **Physical:** Pace, Acceleration, Stamina, Strength, Agility, Jumping.
- **Goalkeeping:** Handling, Reflexes, One-on-ones, Aerial reach, Distribution, Sweeping.
- **Hidden:** Potential (ceiling), Consistency (match-to-match variance), Injury proneness, Adaptability (how fast they learn a tactic and bond with teammates).

### Positions

GK, CB, FB (L/R), WB (L/R), DM, CM, AM, W (L/R), ST. Each player has a familiarity per position: Natural, Accomplished, Unconvincing, Awkward. This multiplies their contribution in that slot (1.00, 0.95, 0.85, 0.70) **[Design]**.

### Overall and role ratings

- **Role rating:** weighted attribute composite for a role (weights in `02-tactics-system.md`), shown as 1 to 5 stars relative to the league.
- **Overall (1 to 100):** best role rating, for the squad list only. The engine never uses overall; it uses phase contributions from the actual role and slot.

## 2. Ageing and development

**[Source] Peak ages.** Studies broadly agree that outfield players peak in the mid-twenties, with position differences:
- An overall peak between 25 and 27; forwards around 25, defenders and midfielders 25 to 27, goalkeepers by about 27; forwards and midfielders decline fastest, defenders and goalkeepers slowest (Linköping study of European players).
- Midfielders peak at 25 to 27; defenders show little curvature; peak age may rise with ability (Dendir, Journal of Sports Analytics, 2016).
- Goalkeepers and centre-backs peak later and can hold that level until about 31 (study of Champions League players, Frontiers in Psychology, 2019).
- Physical peaks come earlier: speed around 25.7, endurance around 24.8, explosiveness around 26 (recent study of 5,203 match performances by elite players, published on PubMed Central).

**[Design] Development model:** continuous, every matchday and off-season week, driven by age, minutes, performance and system fit. Full spec and validation in `05-squad-management.md` section 5.

## 3. Squads

**[Design]** Maximum 25 first-team players: 11 starters, 10 substitutes, 4 reserves (rules in `05-squad-management.md` section 1). Generated squads start at 23 to 25 so there is room to sign. Position quotas at generation: 3 GK, 8 defenders, 7 or 8 midfielders, 5 or 6 forwards, with some versatile players. The academy is a separate pool of 4 to 8 prospects outside the 25.

### Quality structure within a squad

Each squad has a target strength (from the rank template in `06-calibration-and-data.md`) and a depth profile:
- **Starters (11):** centred on the target, with 1 or 2 standouts.
- **Substitutes (10):** the first 6 or so a little below the starters, the rest clearly below. Top clubs have a smaller gap; that is what keeps them strong through rotation, injuries and late substitutions.
- **Reserves (4):** clearly below, often young or ageing.

### Squad profile (identity)

Every generated squad gets a profile tilt so that tactics must fit the players. Example profiles: pace and press, technical, physical and aerial, balanced, young and raw. The tilt shifts which attributes are high without changing the squad's overall level.

**[Data] Why this matters.** In the prototype, with the same overall level:
- A **technical, slow** squad scored 47.5 expected points with patient possession, but only 40.9 with a direct, high-line setup.
- A **pace and press** squad scored 58.5 with that same direct, high-line setup, and its best tactic overall was direct, fast, narrow play with a high press and a high line.

The right tactic depends on the squad.

### Generating a squad to a target

**[Design]** The generator must hit a target team strength, measured through the engine (par points), not just through attribute averages:
1. Draw players for each quota around the target quality, with the profile tilt and the depth profile.
2. Build the best-fitting preset tactic for the squad (the AI method).
3. Compute phase ratings and simulated par.
4. Nudge attribute noise up or down and repeat until par is within about 1 point of the target. This is cheap because a season simulates in milliseconds.

## 4. The league at career start

- **[Data]** 20 clubs whose strengths follow the rank template fitted to real seasons (rank 1 about +1.00 net strength down to rank 20 about -0.88).
- **[Design]** You are assigned a rank, either at random or by your chosen tier. The other 19 slots are AI clubs. Each AI club gets a profile tilt, picks its best-fitting style, and gets chemistry drawn around 0.85 (SD 0.06, clipped to 0.60 to 1.00).

## 5. Club evolution across seasons

- **[Data]** Real club strength is persistent but not fixed: next season's net strength is about **0.85 x this season's**, with a random shock of SD about **0.30** (425 club-season pairs since 2000-01).
- **[Design]** We reproduce that through a slow-moving **club resources** value (a stand-in for budget). Resources follow the 0.85 persistence rule with a smaller shock. Squad quality follows resources through transfers and ageing, not by editing ratings directly. That way, every change to an AI club has a visible cause (they signed someone, their striker aged).
- **[Data]** Promoted clubs: real promoted sides average about **-0.44** net strength in their first season (SD 0.32, 75 cases), roughly 15th to 18th best.

## 6. Transfers

### Volumes

**[Source] anchors:**
- Big-5 league squads had 36% (Germany) to 45% (Spain, Italy) of players who joined within the last year (CIES, 2016 data).
- Premier League new signings played about 16% of league minutes early in 2019-20, the most stable of the big five (CIES).
- Summer 2024: 118 permanent Premier League signings with disclosed fees, about 6 per club, plus free transfers and loans not counted in that figure (Sky Sports).
- January 2024: 12 permanent signings with disclosed fees across the whole league (Sky Sports). January 2023 (the record-spending winter): 64 senior signings (Premier League).

**[Design] Per club, per window (first-team-relevant moves; fringe moves happen too but are cosmetic):**

| Window | Arrivals | Departures | Notes |
|---|---|---|---|
| Summer | Poisson, mean 3.5 (plus your board pick) | Poisson, mean 3.5 | Departures include contract expiries and retirements |
| January | Poisson, mean 0.6 (no arrival about 55% of the time) | Poisson, mean 0.5 | Squad-level quality only, no coups |

### Signing quality

**[Design]** Quality is measured relative to the club's current starting eleven, in league standard deviations of player quality:
- Random summer signing: drawn from about -0.3 SD (SD 0.6) relative to the starting eleven, capped by the club's market band.
- Coup: about 3% of summer signings come from one band above. Never two bands.
- Board marquee pick: +0.8 SD, top of the band.
- January signing: drawn from about -0.5 SD (SD 0.5). Slightly worse value, matching the market reality that January signings tend to cost more for similar quality **[Source: ESPN analysis, about a 20% January markup]**.

### Departures

**[Design]** Per player, per summer:
- Base exit chance about 8% (random sale, player wants out).
- Contract expiry: leaves unless renewed (AI renews 60 to 80% of wanted players).
- Retirement: rising chance from 33, higher for outfield players than goalkeepers.
- **Poaching:** if a player is clearly above the club's band, roughly a 30 to 40% chance a bigger club takes him each summer, unless you picked "Keep your star". In January this drops to about 5%.

## 7. Academy

**[Source] anchors:**
- 97% of former elite academy players aged 21 to 26 never made a Premier League appearance, and only about one in ten made more than 20 league appearances across the top four divisions (official Premier League figures reported by the i newspaper).
- 566 homegrown players made Premier League debuts in the first decade or so of the EPPP (launched 2012-13), which works out to roughly 2 to 3 debutants per club per season (Premier League). Most debuts are cameos, not careers.

**[Design] Intake and promotion:**
- Each summer, 2 or 3 prospects aged 16 to 18 join the academy pool (outside the 25), clearly labelled ACADEMY. Promote one into the 25 when there is a free slot; he can then be given the Breakthrough prospect role.
- Quality is low; potential is drawn from a heavy-tailed distribution.
- About 1 in 10 academy graduates becomes a regular first-team player within three seasons.
- About 1 in 100 promotions is genuinely top class on arrival in the first team.
- **Generational talent:** about 0.5% of club-seasons. Shown as a special event when he arrives (high potential is visible, current ability still developing).
- Youth investment (board option) raises intake quality for three seasons.

## 8. Injuries, fitness, rotation

See `05-squad-management.md` sections 3 and 4.
