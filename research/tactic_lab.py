"""
Tactics lab: does tactical choice matter, is there a dominant setup, and does the right
tactic depend on the squad? Also sizes the January familiarity penalty.

Run: python3 tactic_lab.py   (about 4-6 minutes)
Writes out/tactic_lab.json and out/tactic_lab.md (January costs: january_lab.py)
"""
import itertools
import json
from pathlib import Path

import numpy as np

import engine_prototype as E
import tune_engine_lib as TL

OUT = Path(__file__).parent / "out"
tmpl = json.loads((OUT / "strength_template.json").read_text())
p = json.loads((OUT / "engine_params.json").read_text())
SCALE = p["rating_scale"]
ARCH = list(E.ARCHETYPES)
REPS = 250


def ai_league(seed=7):
    rng = np.random.default_rng(seed)
    teams = []
    for i, s in enumerate(np.array(tmpl["true_net_strength_by_rank"]) * SCALE):
        tilt = {k: rng.normal(0, 0.08) for k in E.ATT + E.DEF}
        ma = np.mean([tilt[k] for k in E.ATT]); md = np.mean([tilt[k] for k in E.DEF])
        for k in E.ATT: tilt[k] -= ma
        for k in E.DEF: tilt[k] -= md
        t = E.Team.from_strength(f"AI{i+1}", s, tilt=tilt, chemistry=float(np.clip(rng.normal(0.85, 0.06), 0.6, 1)),
                                 familiarity=0.9)
        TL.best_fit_archetype(t, p)
        teams.append(t)
    return teams


def season_points(me, league, replace_idx=9, reps=REPS, seed=0, familiarity_path=None, chem_path=None):
    """Expected points of `me` over a 38-game season against the league (me replaces league[replace_idx])."""
    rng = np.random.default_rng(seed)
    opps = [t for i, t in enumerate(league) if i != replace_idx]
    total = np.zeros(reps)
    fixtures = [(o, True) for o in opps] + [(o, False) for o in opps]
    for gi, (o, home) in enumerate(fixtures):
        if familiarity_path is not None:
            me.familiarity = familiarity_path[gi]
        if chem_path is not None:
            me.chemistry = chem_path[gi]
        g = E.simulate_match(me, o, reps, rng, p) if home else E.simulate_match(o, me, reps, rng, p)
        mine, theirs = (g[0], g[1]) if home else (g[1], g[0])
        total += np.where(mine > theirs, 3, np.where(mine == theirs, 1, 0))
    return float(total.mean()), float(total.std() / np.sqrt(reps))


def profile(name, tilt, s):
    t = {k: 0.0 for k in E.ATT + E.DEF}; t.update(tilt)
    ma = np.mean([t[k] for k in E.ATT]); md = np.mean([t[k] for k in E.DEF])
    for k in E.ATT: t[k] -= ma
    for k in E.DEF: t[k] -= md
    return E.Team.from_strength(name, s, tilt=t, chemistry=0.85, familiarity=0.9)


league = ai_league()
s_mid = tmpl["true_net_strength_by_rank"][9] * SCALE
PROFILES = {
    "neutral": {},
    "pace_and_press": dict(TR=0.18, RD=0.18, PR=0.12, BU=-0.15, CR=-0.10, MB=-0.10),
    "technical_slow": dict(BU=0.18, PG=0.12, CR=0.10, TR=-0.18, RD=-0.18, PR=-0.06),
}
import sys
JAN_ONLY = "--january-only" in sys.argv
levels = (0.15, 0.5, 0.85)
grid = list(itertools.product(levels, repeat=6))
results = {}
prev = OUT / "tactic_lab.json"
if JAN_ONLY and prev.exists():
    _prev = json.loads(prev.read_text()); results = _prev["results"]; checks = _prev["checks"]
for pname, tilt in ([] if JAN_ONLY else PROFILES.items()):
    rows = []
    for combo in grid:
        me = profile(pname, tilt, s_mid); me.tactic = E.Tactic(*combo)
        ep, se = season_points(me, league, reps=120, seed=1)
        rows.append((ep, combo))
    rows.sort(reverse=True)
    # re-score the top 10 and the neutral tactic with more replays to remove selection noise
    top = []
    for ep, combo in rows[:10]:
        me = profile(pname, tilt, s_mid); me.tactic = E.Tactic(*combo)
        top.append((season_points(me, league, reps=600, seed=99)[0], combo))
    top.sort(reverse=True)
    me = profile(pname, tilt, s_mid); me.tactic = E.Tactic()
    neutral = season_points(me, league, reps=600, seed=99)[0]
    arch = {}
    for a in ARCH:
        me = profile(pname, tilt, s_mid); me.tactic = E.ARCHETYPES[a]
        arch[a] = season_points(me, league, reps=600, seed=99)[0]
    eps = np.array([r[0] for r in rows])
    results[pname] = dict(
        best=top[0], top5=top[:5], worst=rows[-1], neutral=neutral, archetypes=arch,
        p10=float(np.percentile(eps, 10)), p50=float(np.percentile(eps, 50)), p90=float(np.percentile(eps, 90)),
        corner_share_top20=float(np.mean([sum(v in (0.15, 0.85) for v in c) >= 5 for _, c in rows[:20]])),
    )
    print(pname, "best", top[0], "neutral", round(neutral, 1), "worst", rows[-1][0])

# ---- explicit mechanic checks
if not JAN_ONLY:
    checks = {}
named = {
    "high press + high line": E.Tactic(0.5, 0.6, 0.5, 0.85, 0.85, 0.7),
    "high press + deep line (disconnected)": E.Tactic(0.5, 0.6, 0.5, 0.85, 0.15, 0.7),
    "low block counter": E.Tactic(0.75, 0.55, 0.4, 0.15, 0.15, 0.2),
    "patient possession": E.Tactic(0.15, 0.4, 0.55, 0.6, 0.6, 0.6),
    "direct, high line": E.Tactic(0.85, 0.6, 0.6, 0.5, 0.8, 0.4),
}
for pname, tilt in ([] if JAN_ONLY else PROFILES.items()):
    checks[pname] = {}
    for label, tac in named.items():
        me = profile(pname, tilt, s_mid); me.tactic = tac
        checks[pname][label] = round(season_points(me, league, reps=600, seed=99)[0], 1)
if not JAN_ONLY:
    print(json.dumps(checks, indent=2))

jan = {}   # January costs moved to january_lab.py

(OUT / "tactic_lab.json").write_text(json.dumps(dict(results=results, checks=checks, january=jan), indent=2, default=float))

lines = ["# Tactics lab results (generated by tactic_lab.py)\n",
         f"Team: midtable squad (strength rank 10 of 20), 38-game season vs an AI league using archetypes. "
         f"Grid: 3 levels x 6 sliders = {len(grid)} tactics per squad profile.\n",
         "| Squad profile | Best tactic (dir, tempo, width, press, line, cpress) | Best pts | Neutral pts | 10th pct | Median | 90th pct | Worst |",
         "|---|---|---|---|---|---|---|---|"]
for pname, r in results.items():
    b = r["best"]
    lines.append(f"| {pname} | {tuple(b[1])} | {b[0]:.1f} | {r['neutral']:.1f} | {r['p10']:.1f} | {r['p50']:.1f} | {r['p90']:.1f} | {r['worst'][0]:.1f} |")
lines.append("\n**Archetype expected points by squad profile**\n")
lines.append("| Archetype | " + " | ".join(results) + " |")
lines.append("|---|" + "---|" * len(results))
for a in ARCH:
    lines.append(f"| {a} | " + " | ".join(f"{results[pn]['archetypes'][a]:.1f}" for pn in results) + " |")
lines.append("\n**Mechanic checks (expected points, same midtable squad)**\n")
lines.append("| Setup | " + " | ".join(checks) + " |")
lines.append("|---|" + "---|" * len(checks))
for label in named:
    lines.append(f"| {label} | " + " | ".join(f"{checks[pn][label]:.1f}" for pn in checks) + " |")
(OUT / "tactic_lab.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
