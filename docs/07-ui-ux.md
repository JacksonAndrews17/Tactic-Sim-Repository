# 07. UI and UX

## 1. Principles

- **Numbers first, decoration never.** The audience wants the data: tables, bars, pies and small multiples, not illustrations.
- **One accent colour** for "you" (your club, your selections), neutrals for everything else, red and green only for good and bad deltas.
- **Calm density.** Dense information with generous line height and clear grouping. Think analytics tool, not game lobby.
- **Every control explains itself.** Hover or focus any slider and you see what it trades off, in one line.
- **Show cost before commitment.** Anything with a consequence (January tactic changes, role demotions, the board pick) previews the consequence before you confirm.
- **Fast.** Simulating a half-season should feel instant. A short, skippable results ticker is the only motion that earns its place. No decorative animation, no scroll effects, no 3D.
- **Keyboard friendly.** Tab through slots, arrow keys on sliders, Enter to confirm, Esc to back out.
- **Type:** one sans-serif family (Inter or IBM Plex Sans) with tabular numerals in every table. Light and dark mode.
- **No em dashes** in any copy.

## 2. Navigation

A left rail with six destinations that stay constant all career: **Club**, **Squad**, **Tactics**, **Season**, **Analysis**, **History**.

A top bar shows:
- the season and the phase (Pre-season, First half, January, Second half, Summer)
- years left
- one primary action button that changes by phase: "Simulate to January", "Continue to second half", "Review season", "Start next season".

The primary action is always in the same place. That one button is the game's whole rhythm.

## 3. Screens

### New career
- Seed field (pre-filled with a random seed, editable, shareable).
- Club assignment: "Random" (default) or pick a tier.
- One button: Start.

### Club brief (career start and every summer)
- Club name and colours, tier badge, the board's headline target.
- Par points shown as a band (par plus or minus 7, the luck range).
- Squad strength rank (of 20) and squad profile label (for example "Technical, slow at the back").
- Three key players, and the squad's two biggest weaknesses for its likely style.
- Call to action: "Set up your squad".

### Squad (the squad planner)
Three tabs:

1. **Table** (spreadsheet style, TanStack Table).
   - Columns: name, age, position(s), squad tier (Starter, Substitute, Reserve), **playing-time role** (inline dropdown), best IP role and stars, best OOP role and stars, overall, condition, morale, starts, sub apps, minutes, average rating, goals, assists, xG, xA, contract years.
   - Every column sorts. Column visibility toggles. Filters for position group and tags.
   - A narrow flags column: NEW, ACADEMY, INJURED, POACH RISK.
   - Footer shows the count against the 25-man cap, split 11 / 10 / 4.
2. **Playing time** (Recharts).
   - Pie: share of season minutes by player, grouped and coloured by playing-time role.
   - Pie: share of minutes by role vs the role's target band (a ring per role, or a bar for actual vs target).
   - Per player: a bar of start share against his role's target band, flagged when outside it.
   - Before the season this tab shows *projected* minutes from the selection rules. After each half it shows actuals.
3. **Depth chart:** positions down the side, players ordered by suitability across, with each player's role chip.

A player drawer opens from any row. It shows:
- the attribute grid (1 to 20, colour-scaled)
- role suitability
- an age-curve marker (pre-peak, peak, decline)
- a development sparkline (overall by week this season)
- the form sparkline (last 10 ratings)
- season stats.

### Tactics (the core screen)
Three columns on desktop:

1. **Pitch (left, largest).**
   - Toggle between In possession, Out of possession, Both and Combined.
   - Drag players into the 11 slots, which define the favourite XI.
   - Click a slot to pick its role from a list sorted by the player's stars.
   - Bench order list under the pitch (10 substitutes, drag to reorder).
   - Rest-defence count shown under the IP shape.
2. **Instructions (middle).** Grouped panels: Build-up, Progression, Final third, Transitions, Press and block, Set pieces. Each slider shows its value, a one-line trade-off, and a small marker of the league average.
3. **Readout (right rail).**
   - Phase ratings vs league average as horizontal bars, for your eleven in this tactic.
   - Risk flags in plain language.
   - Physical load gauge.
   - Familiarity bar.
   - In January, the **change cost**: projected familiarity after your edits and the estimated points cost over the remaining games.

**In-game situations panel** (under the instructions):
- Three rows: When leading, When trailing, When level.
- Each row has a slider (protect to push, patient to all-out, settle to go for the win) and a start minute (60, 70 or 80).
- A live readout per row, computed from the same terms the engine uses: "Your box defending is below your squad's level and your normal style is a high press. Sitting deep from 70 minutes will likely concede more than continuing to press."
- A note that changing these costs no familiarity.

Other details:
- Save up to 3 tactics (opponent variants), each with its own familiarity bar.
- "Compare" view: two tactics side by side with the differences highlighted.
- Undo and redo.

### Season
- **Before simulating:** fixtures list with opponent strength and style tags, rest days, and congested weeks highlighted.
- **After a half:** results list (score, xG for and against, one-word verdict), the league table (your row highlighted), and points vs par pace.
- Results ticker: fixtures resolve top to bottom in about 2 seconds, skippable with one key.
- Click any result to open the match view.

### Match view (the visualiser)
- **xG timeline:** cumulative xG for both teams by minute (step chart), with goals marked. Shaded bands show when each side was in a situational mode ("Protecting lead, 70 to 90 minutes").
- **Momentum:** xG share per 10-minute segment as diverging bars.
- **Possession funnel per team:** sequences, past build-up, past progression, final-third entries, shots, big chances. Shows where attacks broke down.
- **Transitions:** high turnovers won and conceded, counter-attack shots and xG.
- **Lineups:** both XIs on a small pitch with minutes, condition at kick-off, match ratings, and substitution times.
- **Shot list:** minute, player, chance type, xG, outcome.
- Insight lines for this match.

### January checkpoint
A single focused page:
1. **What happened:** arrivals and departures as cards (player, role fit, quality vs your starters, starting chemistry and familiarity).
2. **Board mood:** one line plus your half-season Z.
3. **Performance review table** (spreadsheet style): every player's starts, minutes, average rating, xG and xA vs his role's target, with suggested role changes highlighted. Change roles inline.
4. **Your move:** "Keep the system" or "Edit tactic". Editing opens the tactics screen in January mode with the change-cost readout and a diff of what changed. Situational sliders and roles are marked as free to change.
5. Continue.

### Season review
- Final table.
- Verdict card:
  - target vs result
  - points vs par
  - actual points vs expected points from chances (the luck split)
  - grade
  - years left before and after.
- Playing-time pie for the season, top performers, biggest improvers (development).
- Short list of what worked and what didn't, from the insight rules.

### Summer
- Departures and arrivals (cards), academy intake (clearly labelled), the development summary (who improved, who declined, by how much).
- 25-man cap check: if over, choose who to release or loan.
- **Board pick:** 5 cards (6 if you exceeded expectations), each with its concrete effect. Pick one and confirm.
- Then the new club brief with the new tier and par.

### Analysis
- Phase stats vs league average per half-season (bar charts).
- Points vs par over the season (line).
- Injury log and availability by week (small heat strip).
- Player season ratings (table).
- Insight lines, each linked to the stat that triggered it.

### History and career over
Seasons, finishes vs targets, grades, trophies, total Z, and the seed to share.

## 4. Things to avoid

- Gradients, glows, glassmorphism, animated backgrounds, scroll-driven effects.
- Modal stacks. Use side drawers and one-page flows instead.
- Hidden numbers. If the engine uses it and the player can influence it, show it.
- Fake precision. Show par as a band, not a single number to the decimal.
- Placeholder or demo data. Every number shown comes from the engine.
