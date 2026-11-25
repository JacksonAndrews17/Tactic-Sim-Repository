"""
Rotation, fitness and injuries lab.

A midtable squad plays a realistic 38-game calendar (international breaks, a December midweek,
the festive run, two later midweeks). Each of the 11 slots has a starter (quality 0), a backup
(-0.30) and an emergency option (-0.50), in team-rating units per player (1/11 of a team shift).
Playing-time roles decide how often starters are rested, scaled by opponent strength and rest days.

Fitness: condition drops with minutes and tactical load and recovers per rest day. Low condition
costs a little performance (Dupont et al. 2010 found physical output held up across two matches a
week, so this is kept small) and raises injury risk (the same study found injury rates far higher).
Injury base rate: about 4% per 90 minutes played, from the UEFA match incidence of 27.5 per 1000
hours, plus training injuries.

Points come from the engine: expected points vs each opponent are pre-computed on a grid of team
rating shifts and interpolated, so the selection/fitness/injury process can be replayed many times.

Run: python3 rotation_lab.py   (about 3 minutes). Writes out/rotation_lab.md and .json
"""
import json

import numpy as np

import engine_prototype as E
import lab_common as C

p = C.params()
league = C.ai_league(p)
s = C.mid_strength(p)
opp_idx = [i for i in range(20) if i != 9]
rng0 = np.random.default_rng(1)
o1, o2 = rng0.permutation(19), rng0.permutation(19)
FIX = [(opp_idx[i], k % 2 == 0) for k, i in enumerate(o1)] + [(opp_idx[i], k % 2 == 1) for k, i in enumerate(o2)]
# days of rest before each round: weekly, 3 international breaks in autumn, December midweek,
# festive run (Boxing Day, 29-30 Dec, 1-2 Jan), two later midweeks, a March break
GAPS = [7, 7, 7, 14, 7, 7, 7, 14, 7, 7, 7, 14, 7, 3, 4, 7, 7, 6, 3, 3, 7, 7, 3, 4, 7, 7, 7, 7, 7, 14, 7, 7, 7, 7, 7, 3, 4, 7]
assert len(GAPS) == 38

ROLES = {  # base rest chance, extra when rest <= 4 days, forced-rest condition threshold
    "Star player": (0.00, 0.05, 60),
    "Important player": (0.03, 0.15, 68),
    "Regular starter": (0.12, 0.30, 74),
    "Squad player": (0.45, 0.35, 78),
    "Breakthrough prospect": (0.50, 0.35, 78),
}
Q_BACKUP, Q_EMERG = -0.30, -0.50
PHI = 0.35                     # performance cost per player per 100 points of condition below 95
DROP = 24.0                    # condition lost over 90 minutes at neutral load (before stamina)
REC = 3.0                      # condition regained per rest day (average stamina)

# expected points vs each fixture as a function of team rating shift
GRID = np.linspace(-0.40, 0.05, 10)
EXP = np.zeros((38, len(GRID)))
for gi, (oi, home) in enumerate(FIX):
    for j, sh in enumerate(GRID):
        me = E.Team.from_strength("me", s, tilt={k: sh for k in E.ATT + E.DEF}, familiarity=0.95)
        g = E.simulate_match(me, league[oi], 1500, np.random.default_rng(100 + gi), p) if home else \
            E.simulate_match(league[oi], me, 1500, np.random.default_rng(100 + gi), p)
        mine, theirs = (g[0], g[1]) if home else (g[1], g[0])
        EXP[gi, j] = np.where(mine > theirs, 3, np.where(mine == theirs, 1, 0)).mean()
strength_rank = {oi: r for r, oi in enumerate(sorted(opp_idx))}   # league index is template rank order


def load_of(tactic):
    return max(0.0, 0.6 * tactic.engagement + 0.3 * tactic.tempo + 0.3 * tactic.counterpress - 0.6)


def season(roles, load, reps=400, seed=0):
    rng = np.random.default_rng(seed)
    pts_all, inj_all, cond_all, starts_all = [], [], [], []
    for _ in range(reps):
        stam = rng.uniform(11, 18, size=(11, 3))
        cond = np.full((11, 3), 100.0)
        out = np.zeros((11, 3))               # injury days remaining
        q = np.array([0.0, Q_BACKUP, Q_EMERG])
        pts = 0.0; injuries = 0; starts = np.zeros((11, 3)); conds = []
        for gi, (oi, home) in enumerate(FIX):
            gap = GAPS[gi]
            cond = np.minimum(100, cond + REC * np.sqrt(stam / 14) * gap)
            out = np.maximum(0, out - gap)
            out += (rng.random((11, 3)) < 0.012 * gap / 7) * rng.choice([3, 10, 30], size=(11, 3), p=[0.5, 0.4, 0.1])
            importance = 1 - strength_rank[oi] / 18
            shift = 0.0; mins = np.zeros((11, 3))
            for sl in range(11):
                base, cong, thr = ROLES[roles[sl]]
                avail = out[sl] == 0
                pick = 0
                if not avail[0] or cond[sl, 0] < thr:
                    pick = 1
                # rotation targets tired players: fresh legs rotate at half rate, tired ones more often
                elif rng.random() < min(0.9, (base * (1 - 0.6 * importance) + (cong if gap <= 4 else 0))
                                        * (0.5 + max(0.0, 100 - cond[sl, 0]) / 20)):
                    pick = 1 if cond[sl, 1] >= 80 else 0
                if pick == 1 and not avail[1]:
                    pick = 2 if avail[2] else (0 if avail[0] else 2)
                starts[sl, pick] += 1
                # tired starters are replaced around 65' (5 changes max handled loosely: lowest 5 conditions)
                mins[sl, pick] = 90
            tired = sorted(range(11), key=lambda sl: cond[sl, int(np.argmax(mins[sl]))])[:5]
            for sl in tired:
                st = int(np.argmax(mins[sl]))
                if cond[sl, st] < 88:
                    sub = 1 if st == 0 and out[sl, 1] == 0 else (0 if st != 0 and out[sl, 0] == 0 else None)
                    if sub is not None:
                        mins[sl, st] = 65; mins[sl, sub] += 25
            for sl in range(11):
                for k in range(3):
                    if mins[sl, k] > 0:
                        w = mins[sl, k] / 90
                        shift += w * (q[k] - PHI * max(0.0, 95 - cond[sl, k]) / 100) / 11
            conds.append(float(np.mean([cond[sl, int(np.argmax(mins[sl]))] for sl in range(11)])))
            pts += np.interp(shift, GRID, EXP[gi])
            # condition loss and match injuries
            played = mins > 0
            pre = cond.copy()
            cond = np.where(played, cond - (mins / 90) * (DROP + 12 * load) * (1.25 - stam / 40), cond)
            risk = 0.04 * (mins / 90) * (1 + 3 * np.maximum(0, 85 - pre) / 100) * (1.3 if gap <= 4 else 1.0)
            hit = played & (rng.random((11, 3)) < risk)
            injuries += int(hit.sum())
            out += hit * rng.choice([4, 14, 40, 120], size=(11, 3), p=[0.35, 0.40, 0.20, 0.05])
        pts_all.append(pts); inj_all.append(injuries); cond_all.append(np.mean(conds)); starts_all.append(starts)
    st = np.mean(starts_all, axis=0)
    return dict(points=float(np.mean(pts_all)), se=float(np.std(pts_all) / np.sqrt(reps)),
                match_injuries=float(np.mean(inj_all)), avg_xi_condition=float(np.mean(cond_all)),
                starter_start_share=float(st[:, 0].sum() / (38 * 11)),
                backup_start_share=float(st[:, 1].sum() / (38 * 11)),
                emergency_start_share=float(st[:, 2].sum() / (38 * 11)))


neutral_load = load_of(E.Tactic())
press_load = load_of(E.ARCHETYPES["Gegenpress"])
POLICIES = {
    "never rotate (all Star player)": ["Star player"] * 11,
    "role-based (2 Star, 4 Important, 5 Regular starter)": ["Star player"] * 2 + ["Important player"] * 4 + ["Regular starter"] * 5,
    "heavy rotation (all Squad player)": ["Squad player"] * 11,
}
res = {}
for lname, load in (("neutral load", neutral_load), ("high-press load", press_load)):
    for pname, roles in POLICIES.items():
        r = season(roles, load, seed=3)
        res[f"{pname}, {lname}"] = {k: round(v, 3) for k, v in r.items()}
        print(pname, lname, res[f"{pname}, {lname}"], flush=True)

(C.OUT / "rotation_lab.json").write_text(json.dumps(dict(load_neutral=neutral_load, load_press=press_load, results=res), indent=2))
lines = ["# Rotation, fitness and injuries lab (generated by rotation_lab.py)\n",
         "Midtable squad, 400 replays of the selection, fitness and injury process per policy, points from the engine. "
         f"Tactical load: neutral {neutral_load:.2f}, high press {press_load:.2f}. Same tactic in the engine for every row, "
         "so differences come from selection, condition and injuries only.\n",
         "| Policy | Load | Points | Match injuries per season | Avg XI condition | Starter / backup / emergency share of starts |",
         "|---|---|---|---|---|---|"]
for k, v in res.items():
    pol, load = k.rsplit(", ", 1)
    lines.append(f"| {pol} | {load} | {v['points']:.1f} | {v['match_injuries']:.1f} | {v['avg_xi_condition']:.1f} | "
                 f"{v['starter_start_share']:.0%} / {v['backup_start_share']:.0%} / {v['emergency_start_share']:.0%} |")
(C.OUT / "rotation_lab.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
