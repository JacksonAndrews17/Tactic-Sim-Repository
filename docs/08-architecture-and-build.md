# 08. Architecture and build

This is the build spec. `BUILD_PROMPT.md` at the repo root says how to launch the one-shot build, and `BUILD_CHECKLIST.md` is the checklist the build must tick off with evidence.

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| App | Vite + React 18 + TypeScript (strict) | Fast, simple, no server needed |
| State | Zustand (career store + UI store) | Small, explicit, easy to persist |
| Engine | Pure TypeScript in `src/engine`, no React or DOM imports | Testable in isolation, runs in a Web Worker |
| Randomness | Seeded PRNG (xoshiro128**), one stream per season derived from the career seed | Reproducible seeds and bug reports |
| Saves | IndexedDB via `idb-keyval`, versioned save format | A career is a few MB at most |
| Charts | Recharts (pie, bar, line, area) | Simple, enough for every chart in `07` |
| Tables | TanStack Table (sorting, filtering, column visibility) | Spreadsheet-style squad and stats tables |
| Styling | CSS modules or Tailwind with design tokens (one accent colour, neutrals, red/green for deltas) | Clean, consistent, no component-library look |
| Unit and calibration tests | Vitest | Calibration is a test suite, not a one-off |
| End-to-end | Playwright | Plays seasons through the real UI |
| Hosting | Static build (Vercel-ready); no backend in v1 | Single-player game |
| Research | Python in `research/` (numpy, pandas, scipy) | Source of every tuned constant and target |

## 2. Repository layout

```
/
  CLAUDE.md                 rules for Claude Code
  BUILD_PROMPT.md           how to launch the one-shot build
  BUILD_CHECKLIST.md        acceptance checklist, ticked with evidence during the build
  README.md
  docs/                     the spec (01 to 08, sources)
  research/                 Python reference engine, labs, real data, outputs (read-only during the build)
  src/
    engine/
      rng.ts                seeded PRNG and stream derivation
      calibration/          JSON copied from research/out (params, template, targets, lab expectations)
      types.ts              shared engine types
      ratings.ts            players + roles + shape + condition -> phase ratings (recomputed every matchday)
      match.ts              the phase engine (port of research/engine_prototype.py v0.5)
      situational.ts        lead / trail / level target shapes, instability
      playerEvents.ts       attribution of shots, goals, chances, turnovers to players; match ratings
      calendar.ts           38-round calendar with breaks, festive run, midweeks
      selection.ts          favourite XI, playing-time roles, rotation, bench, substitutions
      fitness.ts            condition, recovery, injuries
      season.ts             matchday loop, January pause, table
      familiarity.ts        tactic distance, convex January cost, chemistry pairs
      development.ts        continuous progression (port of research/progression_model.py)
      morale.ts             light morale
      board.ts              tiers, par, Z, grades, years left
      squadgen.ts           squad and league generation to a target strength
      transfers.ts          summer and January windows, departures, academy, 25-man cap
      insights.ts           rule-based explanation lines
      ai.ts                 AI clubs: best-fit archetype, roles, January behaviour
    worker/                 engine worker entry and message protocol
    store/                  Zustand slices: career, ui
    ui/
      screens/              NewCareer, ClubBrief, Squad, Tactics, Season, MatchView, January, Review, Summer, Analysis, CareerOver
      components/           Pitch, SlotPicker, SliderRow, SituationPanel, Readout, DataTable, Drawer, PieCard, XgTimeline, Funnel
  tests/
    engine/                 unit tests per module
    calibration/            league and match targets, slider balance, exploit search, January, situational, rotation, progression
    e2e/                    Playwright: two full seasons through the UI
```

## 3. Core types (sketch)

```ts
type Attr = number; // 1..20
type PlayingTimeRole = 'star' | 'important' | 'regular' | 'squad' | 'prospect' | 'fringe' | 'emergency';
type SquadTier = 'starter' | 'substitute' | 'reserve';            // 11 / 10 / 4, max 25
interface Player {
  id: string; name: string; age: number; positions: Record<Position, Familiarity>;
  attrs: Record<AttrKey, Attr>;                                  // changes a little every tick
  hidden: { potential: number; consistency: number; injuryProne: number; adaptability: number; lateDeveloper: boolean };
  role: PlayingTimeRole; condition: number; injury?: { daysLeft: number; kind: string };
  morale: number; form: number[];                                // last 10 match ratings
  tacticFamiliarity: Record<TacticId, number>; contractYears: number; tags: ('NEW' | 'ACADEMY')[];
  season: { starts: number; subApps: number; minutes: number; goals: number; assists: number; xg: number; xa: number; ratings: number[] };
}
interface Slot { id: string; ipPos: PitchPos; oopPos: PitchPos; ipRole: IpRole; oopRole: OopRole; playerId: string }
interface Situational { leadMode: number; leadFrom: 60 | 70 | 80; trailMode: number; trailFrom: 60 | 70 | 80; levelMode: number; levelFrom: 60 | 70 | 80 }
interface Tactic {
  id: TacticId; name: string; slots: Slot[];                     // the favourite XI
  bench: string[];                                               // bench order (preferences, 10 names)
  sliders: Record<SliderKey, number>;                            // 0..1
  situational: Situational;                                      // free to change, no familiarity cost
  setPieces: { corners: 'near' | 'far' | 'short'; marking: 'zonal' | 'man' | 'hybrid' };
}
interface PhaseRatings { BU: number; PG: number; CR: number; FN: number; TR: number; SP: number; PR: number; MB: number; BX: number; GK: number; RD: number; SD: number }
interface MatchResult {
  round: number; home: string; away: string; goals: [number, number]; xg: [number, number];
  segments: { minute: number; xg: [number, number]; mode: [string, string] }[];   // for the xG timeline
  funnel: [Funnel, Funnel]; lineups: [Lineup, Lineup]; subs: SubEvent[]; events: MatchEvent[];
}
interface Career { seed: string; season: number; phase: Phase; clubs: Club[]; calendar: Round[]; results: MatchResult[]; board: BoardState; history: SeasonRecord[] }
```

## 4. Build order (one session, each phase gated)

Do not start a phase until the previous phase's gate passes. Show the gate's command output in the conversation.

| Phase | Build | Gate |
|---|---|---|
| A. Foundation | Scaffold, tooling (`npm run verify` = typecheck + lint + unit + calibration + e2e), PRNG, calibration JSON copied from `research/out` | `npm run verify` runs (empty suites pass) |
| B. Engine | `match.ts` + `situational.ts`, a port of `research/engine_prototype.py` v0.5 with the same parameters | Calibration tests (section 5, items 1 and 2) pass; a parity test against fixtures exported from the Python engine is within tolerance |
| C. Players to ratings | Attributes, roles, positions, shape weights, condition -> phase ratings; squad and league generation to target strength; AI best-fit archetype | A generated league's par points by rank match the template within 2 points; squad rules hold (25 max, 2 GK, 9 named subs) |
| D. Season systems | Calendar, selection and rotation, fitness, injuries, substitutions, player events and ratings, chemistry, familiarity, development ticks, morale, January pause | Rotation, progression, January and situational tests (section 5, items 5 to 8) pass |
| E. Career | Board (tiers, par, Z, grades, years left), transfers (summer and January), academy, 25-man cap, club evolution, promotion and relegation of AI clubs | A 10-season headless autoplay completes with no errors; career length under par play has a median of 5 to 7 seasons |
| F. UI | Every screen in `07-ui-ux.md` section 3, wired to the worker | Playwright test plays two full seasons through the UI, including a January change and a summer board pick |
| G. Analysis and polish | Match visualiser, insights, analysis screen, keyboard support, accessibility basics, save and load, shareable seeds | Exploit test (section 5, item 4) passes; screenshots of every screen reviewed against `07`; `npm run build` passes |

## 5. Tests that protect the design

Tolerances are deliberately loose enough for a TypeScript port with a different PRNG, and tight enough to catch a broken mechanic. Expected values come from `research/out/*.json`.

1. **League calibration:** 300 simulated seasons of a generated league.
   - Mean points by finishing position: RMSE under 2.0 against the real curve, and no position off by more than 4.5 points. The Python reference sits at RMSE 1.5, with the extremes slightly compressed (champion 3.6 low, 20th 3.3 high).
   - Draw rate 21.5 to 25.5%.
   - Goals per game 2.7 to 3.0.
   - Shots per team 12.0 to 13.5.
   - Goals per shot 0.10 to 0.125.
   - Home goal multiplier 1.15 to 1.30.
2. **Strength response:** log-shots slope and log-conversion slope each 0.4 to 0.6 per unit of strength difference.
3. **Slider balance:** for a neutral squad, each slider's high end minus low end is within 1.5 points a season.
4. **Exploits:** best tactic from a grid search differs across at least three squad profiles. No profile's best tactic beats par by more than 8 points. The best tactic beats the median tactic by at least 2 points for at least one profile.
5. **Situational:** for the attack-and-press profile, protect scores below keep playing. For the solid-defence profile, protect scores at least as well as keep playing, minus 0.3. Directional, using 800+ replays.
6. **January:** cost increases monotonically with tactic distance. Distance 1.0 costs between 3 and 6 points over the run-in. Fixing a misfit at distance 0.25 to 0.5 is net positive.
7. **Rotation and fitness:** role-based rotation scores at least as well as never rotating, minus 0.5. Heavy rotation scores below role-based. Role-based rotation has fewer match injuries than never rotating, and match injuries per season are within 30% of `research/out/rotation_lab.json`. For favourite-XI players, start share falls with role (Star at least 85% when fit, then Important, Regular starter, Squad player and Breakthrough prospect). Non-XI players' start shares land inside their role's typical band.
8. **Progression:** overall peak age 26 to 28; physical peak 24 to 26; under-21s with high minutes outgrow those with low minutes; age 29 to 31 regulars in a well-fitting system decline less than those without.
9. **Determinism:** same seed and inputs give byte-identical career state after a season.
10. **Rules:** 25-man cap enforced in every window; 9 named substitutes; at most 5 substitutions; situational and role changes cost no familiarity.

## 6. Acceptance criteria (what "done" means)

- Every item in `BUILD_CHECKLIST.md` is ticked with evidence (test output, command output or a screenshot path).
- `npm run verify` exits 0 and `npm run build` exits 0.
- A new player can start a career, read the club brief, set roles, build a tactic with IP and OOP shapes and situational sliders, simulate to January, see results, the table and the match visualiser, change roles and tactic with the cost shown, finish the season, read the review, pick a board option, and start season two, all without dev tools.
- Every number the UI shows comes from the engine. No placeholders, no lorem ipsum, no hard-coded demo data.
- Deviations from the docs are listed in `docs/DEVIATIONS.md` with the reason.
- No em dashes in user-facing copy.

## 7. Difficulty, honestly

The research has already answered the hard questions: the engine design, the calibration targets, the balance method, the January, situational, rotation and progression rules. What's left is a large but well-specified build. The riskiest parts are:
1. The player-to-phase ratings pipeline, which is designed but not prototyped. It must land generated leagues on the strength template.
2. The pitch editor with two shapes.
3. Keeping the calibration and exploit tests green once real players replace phase ratings.

The build order is arranged so those surface early.
