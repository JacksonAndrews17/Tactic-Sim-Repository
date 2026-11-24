# 02. Tactics system

Labels: **[Data]** from our analysis, **[Source]** from FM material or research, **[Design]** our choice.

## 1. What FM does today (the reference point)

**[Source]** Football Manager 26 (released late 2025) rebuilt tactics around two shapes:
- **Separate In Possession (IP) and Out of Possession (OOP) formations**, using the same eleven players. The tactics screen has four views: In Possession, Out of Possession, Both (side by side) and Combined (average positions across phases).
- **Roles split by phase.** IP roles and a new set of OOP roles that define how a player slots into a high press, a mid block or a low block. Some old roles (Mezzala, Enganche, Trequartista) were removed. Each role gets a 1 to 5 star suitability rating for the player in the slot.
- **Instructions grouped by phase**, each a 2 to 5 notch choice:
  - IP overview: Passing Directness, Tempo, Time Wasting, Attacking Transition (counter, standard, patient), Attacking Width, Creative Freedom, Play for Set Pieces.
  - IP build-up: Build-Up Strategy (play through press, mixed, direct), Goal Kicks, GK distribution speed and target.
  - IP progression and final third: Pass Reception, Dribbling, Supporting Runs, Progress Through (left, balanced, right), Patience, Shots from Distance, Crossing Style.
  - OOP: Line of Engagement (high press, mid block, low block), Defensive Line, Defensive Line Behaviour (balanced, offside trap, step up), Trigger Press, Defensive Transition (counter-press, standard, regroup), Tackling, plus phase options like Pressing Trap, Short GK Distribution and Cross Engagement.
- **Pairing logic** in community guides: a high press should pair with a higher line, a low block with a deeper line, counter-press with a high press, "play through press" with short goal kicks.

**[Source]** FM27, per Sports Interactive's FM27 feature pages and early guides, keeps the dual formations and adds 10 preset tactical styles (Control Possession, Gegenpress, Tiki-Taka, Vertical Tiki-Taka, Wing Play, Route One, Fluid Counter-Attack, Direct Counter-Attack, Catenaccio, Park the Bus, plus a clean slate), a 7-step mentality scale, and "Tactical Effectiveness", which combines players' tactical understanding, their ability to execute the instructions, and their acceptance of the manager's ideas.

**[Source]** Familiarity in older FM versions: each part of a tactic (formation, mentality, instructions) has its own familiarity, and changing that part lowers it. Radical mid-season changes cause a big familiarity drop that takes weeks to rebuild.

## 2. Where we go further

FM's weakness for a pure tactics game is that instructions are coarse notches whose effects are hidden. Ours should be **more granular, more transparent, and every option should have a visible cost**. Six upgrades:

1. **Continuous sliders (0 to 100) instead of 3 to 5 notches.** Each slider shows a live trade-off readout, for example "Line height 78: compresses midfield (+), exposed to balls in behind given your centre-backs' pace (-)".
2. **Shapes per phase, including rest defence.** An IP shape (for example 3-2-5 or 2-3-5) and an OOP shape (for example 4-4-2 mid block or 5-4-1 low block). The number of players behind the ball in possession is derived from the IP shape and feeds the rest-defence rating directly.
3. **Phase-specific instructions.** Separate settings for the high-press, mid-block and low-block phases, so "press high from goal kicks, then drop into a 4-4-2" is expressible.
4. **In-game situation sliders.** Three sliders set before the season, each with a start minute (60, 70 or 80), applied automatically by the sim (section 6). They give in-game management without pausing every match, and changing them costs no familiarity.
5. **Opponent variants.** Up to 3 trained tactics (for example vs stronger, vs similar, vs weaker), selected automatically by opponent strength. Every extra tactic splits training time, so each one is less familiar. That trade-off is the realistic part.
6. **Set-piece routines.** Corner delivery (near post, far post, short), defensive marking (zonal, man, hybrid), with outcomes that depend on heading, jumping and set-piece taking.

## 3. The settings (v1 list)

All sliders run 0 to 100 internally as 0.0 to 1.0. The engine prototype implements the first six (marked P). The rest are v1 features that map onto the same engine terms.

### In possession

| Setting | Low end | High end | Main engine effect | Depends on (fit) |
|---|---|---|---|---|
| Directness (P) | Short, patient | Long, direct | Low: more retention under press, slower attacks. High: bypasses the press, loses the ball more, stronger runs in behind against high lines | Low needs build-up quality. High needs pace and runners |
| Tempo (P) | Slow | Fast | More sequences for both sides, less retention, higher fatigue | Stamina, decisions |
| Width (P) | Narrow | Wide | Wide: more final-third entries and corners, lower quality chances. Narrow: better chances, struggles against a deep block | Crossing and aerial play vs opponent box defence |
| Build-up route | Through the press | Over the press | Like directness but only in your own third | GK and CB passing |
| Patience in final third | Shoot early | Work it into the box | Shot volume vs shot quality | Finishing, long shots |
| Creative freedom | Disciplined | Expressive | Raises variance of chance quality | Flair, decisions |
| Overload side | Left | Right | Shifts chance creation to one flank; opponent's weak side matters | Wide players on that side |
| Rest defence | 2 behind the ball | 4 behind the ball | Derived from IP shape. More bodies back means fewer counters conceded and less attacking presence | Defenders' pace, positioning |

### Out of possession

| Setting | Low end | High end | Main engine effect | Depends on (fit) |
|---|---|---|---|---|
| Line of engagement (P) | Low block | High press | High: suppresses opponent build-up, more high turnovers won. Costs stamina; space behind the press if beaten | Pressing quality, work rate, stamina |
| Defensive line (P) | Deep | Very high | High: compresses the pitch, but exposed in behind. Deep: crowds the box, concedes territory | Defenders' pace and positioning |
| Defensive transition (P) | Regroup | Counter-press | Counter-press: regain some balls instantly; if bypassed, the counter is more dangerous | Pressing quality, stamina, organisation |
| Pressing trap | Off | Force wide or inside | Raises press bite in one zone, opens the other | Pressing quality |
| Tackling | Ease off | Aggressive | More regains, more fouls and cards, more set pieces conceded | Tackling, aggression |
| Cross engagement | Hold position | Contest | Fewer crosses allowed vs more space inside | Wide players' work rate |
| Offside trap | Off | On | Cuts some through balls, catastrophic when it fails | Defenders' concentration, line coordination (chemistry) |

### Pairing rules are emergent, not hard-coded

**[Design]** We do not block "silly" combinations. The engine punishes them, and the tactic readout warns about them. Example: pressing high with a deep line creates a "disconnected block". The press loses its bite and the space between the lines opens. In the first version of our prototype this penalty was too weak and the automated search found "high press with a deep line" was the best tactic for every squad. We strengthened the mechanic and the exploit disappeared, and the same search then caught two more dominant setups before the engine passed **[Data]**. That is the reason an automated exploit search is part of the build plan (see `03-match-engine.md`).

## 4. Roles

**[Design]** Each slot has an IP role and an OOP role. Roles do two things: they decide which attributes feed which phase rating, and they shift the team's shape and risk profile slightly.

Starter IP roles (about 25): Sweeper keeper, Ball-playing keeper, Line-holding keeper, Ball-playing CB, Stopper CB, Covering CB, Overlapping CB (back three), Inverted full-back, Overlapping full-back, Wing-back, Anchor, Deep-lying playmaker, Ball-winning midfielder, Box-to-box, Advanced playmaker, Shadow striker, Winger, Inside forward, Wide playmaker, Target forward, Poacher, Channel forward, False nine, Pressing forward, Complete forward.

Starter OOP roles (about 12): Press leader, Cover shadow forward, Pressing midfielder, Screening midfielder, Covering midfielder, Tracking wide player, Wide outlet (stays high), Stopper (steps out), Cover (drops), Full-back holding width, Full-back tucking in, Sweeper keeper.

Each role has an attribute weight vector per phase. Example:

| Role | Phase it feeds | Key attributes (weights sum to 1 per phase) |
|---|---|---|
| Ball-playing CB (IP) | Build-up | Passing 0.30, Composure 0.25, Vision 0.15, First touch 0.15, Decisions 0.15 |
| Inverted full-back (IP) | Build-up, rest defence | Passing, first touch, positioning, pace |
| Inside forward (IP) | Chance creation, finishing | Dribbling, finishing, off the ball, acceleration |
| Target forward (IP) | Direct play, set pieces | Heading, strength, jumping, first touch |
| Press leader (OOP) | Pressing | Work rate 0.30, Stamina 0.25, Acceleration 0.20, Aggression 0.10, Anticipation 0.15 |
| Cover (OOP, CB) | Rest defence | Pace 0.35, Positioning 0.30, Anticipation 0.20, Concentration 0.15 |

Suitability stars come from how well the player's attributes match the role's weights compared with the league distribution, plus position familiarity.

## 5. Familiarity and chemistry

Two separate meters. Players care about both, and January is where they bite.

### Tactical familiarity (how well the system is drilled)

- **Per player, per tactic.** Each player has a familiarity value for each trained tactic. Team familiarity is the minutes-weighted average of the starting eleven.
- **Pre-season:** builds to about 0.95 automatically.
- **In-season:** recovers towards 0.95 with a time constant of 10 matches **[Design]**. That is slower than pre-season, because there is no training camp.
- **New signings** arrive at about 0.40 familiarity with your system. Two new starters alone take team familiarity from 0.95 to about 0.85.
- **Free changes:** situational sliders, playing-time roles and the bench order are not part of the tactic distance. They cost no familiarity and do not touch chemistry.
- **Changing the tactic** drops everyone's familiarity, and the cost rises steeply with the size of the change. Tactic distance (0 to 1):

  `distance = 0.25 x (share of IP slots moved) + 0.25 x (share of OOP slots moved) + 0.20 x (share of roles changed) + 0.30 x min(1, 2 x mean absolute slider change)`

  `new familiarity = max(0.20, familiarity - (0.30 x distance + 0.55 x distance^2))`

  | Distance | Example | Familiarity after (from 0.95) |
  |---|---|---|
  | 0.10 | A few slider nudges | 0.91 |
  | 0.25 | Rethink the build-up and a couple of roles | 0.84 |
  | 0.50 | New out-of-possession shape plus several roles | 0.66 |
  | 0.75 | New shapes and most roles | 0.42 |
  | 1.00 | Everything | 0.20 |

  The convex curve is deliberate. Small, targeted fixes are nearly free. Tearing it all up is expensive, so a January overhaul has to be clearly worth it.

**Why January is the sharp end.** January has genuine upsides:
- You can fix a tactic that doesn't suit the squad.
- You can fold in new signings.
- You can re-assign playing-time roles based on half a season of evidence.

The costs are stepped to match. If you sign two players and redesign the tactic around them, you pay twice: the newcomers are unfamiliar, and everyone else's familiarity drops because you changed the system. If you slot them into the existing system, you pay only the first cost. The January lab measures these choices in points (`06-calibration-and-data.md`, section 7).

### Squad chemistry (who has played with whom)

- **Pairwise shared minutes.** For each pair of players that are neighbours in the shape (CB and CB, full-back and winger, the midfield three, the front line), chemistry grows with minutes played together and saturates. Team chemistry is the average across the starting eleven's neighbour pairs. This mirrors how researchers measure familiarity: one study of Premier League matches measured it as months each pair had played together, weighted by minutes **[Source]**.
- **Carries over between seasons.** A stable core keeps its chemistry. That rewards continuity, which matches the evidence: Premier League clubs that kept more of their squad finished higher even after controlling for the previous season's performance, and the effect was stronger for goals scored than goals conceded **[Source: "Does Stability Foster Team Performance?", Premier League 1998-99 to 2006-07, stability effect on points beta 0.14]**.
- **In the engine,** chemistry and familiarity reduce coordination-heavy actions (build-up, progression, press bite, counter-press regains, line compactness) much more than individual ones (finishing, goalkeeping). This follows the same research.

## 6. In-game situation sliders

Set before the season, adjustable in January, applied automatically in every match. **Changing them costs no familiarity or chemistry**: the team is playing the same football, just leaning one way late in games.

| Slider | Range | Starts from | Default (yours) |
|---|---|---|---|
| When leading | -1 protect the lead, 0 keep playing your way, +1 push for more | 60, 70 or 80 minutes | 0, from 70 |
| When trailing | 0 stay patient, 1 all-out attack | 60, 70 or 80 minutes | 0.5, from 70 |
| When level | -1 settle for the point, +1 go for the win | 60, 70 or 80 minutes | 0, from 80 |

**How they work [Design, prototyped in `research/engine_prototype.py`]:**
- Each mode pulls the tactic toward a **target shape** by the slider's intensity:
  - **Protect:** directness 0.65, tempo 0.20, width 0.40, engagement 0.10, line 0.20, counter-press 0.10. Also fewer attacks of your own, and the game slows down (both sides get up to 15% fewer attacks at full intensity).
  - **Push:** directness 0.70, tempo 0.85, width 0.70, engagement 0.85, line 0.80, counter-press 0.80. Also more bodies forward: more attacks and chances, but counters against you get more dangerous.
- **Whether it helps depends on the squad.** The engine's fit terms apply to the shifted tactic, so sitting deep only works if your box defending and midfield screen are good for your squad.
- **Philosophy distance creates instability.** The further the mode pulls the team from its normal style, the less coordinated it is while that mode is active: `instability = 0.40 x (total slider distance from your normal tactic) / 1.6`, applied like a coordination penalty. Its press loses bite, gaps open and the box gets messier. A high-pressing attacking side that suddenly sits deep pays this in full. A side that already defends deep barely notices.
- **Natural game-state behaviour** (leaders slightly more cautious, trailers slightly bolder from half-time) is always there, underneath the sliders. It is tuned so the league's draw rate matches real data.
- **AI clubs** have situational defaults per archetype. For example, low-block sides protect leads hard and pressing sides keep pressing.

**What the situational lab shows [Data]** (`research/situational_lab.py`, two midtable squads at the same overall level, 800 seasons per setting, slider active from 70 minutes):

| Squad | When leading: protect | Keep playing | Push for more | Leads at 70 minutes held (protect vs keep) |
|---|---|---|---|---|
| Attack and press (strong attack and press, weak box defending) | 53.1 pts | **54.3 pts** | 54.1 pts | 83.8% vs 86.7% |
| Solid defence (strong box and screen, modest attack) | 51.6 pts | 51.3 pts | 50.4 pts | 87.8% vs 86.6% (lean protect best at 51.8) |

Sitting deep for the last 20 minutes costs the attacking, pressing side about 1.2 points a season and lets more leads slip, while the solid side gains a little by protecting and loses by pushing. When trailing, all-out attack is worth about +0.8 points to the attacking side and nothing measurable to the solid one. These are season totals for a setting that only touches the last stretch of some matches, so modest numbers are the realistic outcome.

## 7. The tactic readout (what makes it transparent)

On the tactics screen, a right-hand panel updates live:
- **Phase ratings vs league average** for your current eleven in this tactic: build-up, progression, chance creation, finishing, transitions, set pieces, and on the defensive side pressing, block, box defence, goalkeeping, rest defence, set-piece defence.
- **Risk flags** in plain language, generated from the same terms the engine uses ("Disconnected block: press 80 with line 35", "Slow centre-backs for this line height", "Press load high for this squad's stamina").
- **Physical load** gauge (season-long fatigue cost of the system).
- **Familiarity** now, and in January, the familiarity cost of the pending changes before you confirm them.
- **Situation readouts:** one line per situational slider predicting whether it helps this squad, from the same fit and instability terms the engine uses.
