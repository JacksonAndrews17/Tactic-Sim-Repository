"""
Slider symmetry pass: for a NEUTRAL squad (no profile tilt), each slider's two ends should be
worth about the same over a season. Squad profile, not the slider itself, should decide which
end is right. For each slider we tune one payoff coefficient by bisection so that
points(slider=0.85) - points(slider=0.15) ~ 0, holding the other sliders at 0.5.

Run: python3 balance_sliders.py   (updates out/engine_params.json, about 3 minutes)
"""
import json
from pathlib import Path

import numpy as np

import engine_prototype as E
import tune_engine_lib as TL

OUT = Path(__file__).parent / "out"
p = json.loads((OUT / "engine_params.json").read_text())
tmpl = json.loads((OUT / "strength_template.json").read_text())
SCALE = p["rating_scale"]

# slider index -> (coefficient, sign): sign +1 means raising the coefficient favours the HIGH end
SLIDERS = {
    0: ("dir_gain", +1),      # directness
    1: ("tempo_gain", +1),    # tempo
    2: ("width_q", -1),       # width (quality cost of crossing)
    3: ("hi_to_press", +1),   # engagement (how many build-up failures become high turnovers)
    4: ("compact", +1),       # line height: exposure in behind stays strong (pace-dependent); compactness is the balancing benefit
    5: ("cp_risk", -1),       # counter-press (risk when bypassed)
}
NAMES = ["directness", "tempo", "width", "engagement", "line", "counterpress"]


def build_league(params):
    rng = np.random.default_rng(7)
    teams = []
    for i, s in enumerate(np.array(tmpl["true_net_strength_by_rank"]) * SCALE):
        tilt = {k: rng.normal(0, 0.08) for k in E.ATT + E.DEF}
        ma = np.mean([tilt[k] for k in E.ATT]); md = np.mean([tilt[k] for k in E.DEF])
        for k in E.ATT: tilt[k] -= ma
        for k in E.DEF: tilt[k] -= md
        t = E.Team.from_strength(f"AI{i+1}", s, tilt=tilt, chemistry=0.85, familiarity=0.9)
        TL.best_fit_archetype(t, params)
        teams.append(t)
    return teams


def pts(league, params, slider_idx, value, reps=500):
    vals = [0.5] * 6; vals[slider_idx] = value
    me = E.Team.from_strength("ME", tmpl["true_net_strength_by_rank"][9] * SCALE, tactic=E.Tactic(*vals))
    rng = np.random.default_rng(11)
    total = np.zeros(reps)
    for i, o in enumerate(league):
        if i == 9:
            continue
        for home in (True, False):
            g = E.simulate_match(me, o, reps, rng, params) if home else E.simulate_match(o, me, reps, rng, params)
            mine, theirs = (g[0], g[1]) if home else (g[1], g[0])
            total += np.where(mine > theirs, 3, np.where(mine == theirs, 1, 0))
    return total.mean()


import sys
RESET = {"beat_press": 0.35, "behind": 0.60, "press_eff": 0.55, "compact": 0.45, "line_counter": 0.80}   # restore levers used in the first pass
only = [int(x) for x in sys.argv[1:]] or list(SLIDERS)
if 3 in only:
    p.update({"beat_press": 0.35, "press_eff": 0.55})
if 4 in only:
    p.update({"compact": 1.20, "line_counter": 0.40, "behind": 0.60})
prev = OUT / "slider_balance.json"
log = json.loads(prev.read_text()) if prev.exists() else {}
for idx, (coef, sign) in ((i, SLIDERS[i]) for i in only):
    league = build_league(p)
    p.setdefault(coef, E.P[coef])
    lo, hi = 0.0, max(1.2, 3 * p[coef], 4.0 if coef == "compact" else 0)
    for it in range(9):
        mid = (lo + hi) / 2
        q = dict(p); q[coef] = mid
        gap = pts(league, q, idx, 0.85) - pts(league, q, idx, 0.15)
        # if the high end is too good, move the coefficient against it
        if gap * sign > 0:
            hi = mid
        else:
            lo = mid
    p[coef] = round((lo + hi) / 2, 4)
    q = dict(p)
    final_gap = pts(league, q, idx, 0.85, 800) - pts(league, q, idx, 0.15, 800)
    log[NAMES[idx]] = dict(coefficient=coef, value=p[coef], high_minus_low_points=round(float(final_gap), 2))
    print(NAMES[idx], log[NAMES[idx]], flush=True)

(OUT / "engine_params.json").write_text(json.dumps(p, indent=2))
(OUT / "slider_balance.json").write_text(json.dumps(log, indent=2))
