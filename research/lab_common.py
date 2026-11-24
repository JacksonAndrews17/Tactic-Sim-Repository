"""Shared helpers for the labs: the AI league, squad profiles, and season evaluation."""
import copy
import json
from pathlib import Path

import numpy as np

import engine_prototype as E
import tune_engine_lib as TL

OUT = Path(__file__).parent / "out"
TMPL = json.loads((OUT / "strength_template.json").read_text())


def params():
    return json.loads((OUT / "engine_params.json").read_text())


def ai_league(p, seed=7):
    """19 AI clubs plus a placeholder at rank 10, each picking its best-fitting archetype."""
    rng = np.random.default_rng(seed)
    teams = []
    for i, s in enumerate(np.array(TMPL["true_net_strength_by_rank"]) * p["rating_scale"]):
        tilt = {k: rng.normal(0, 0.08) for k in E.ATT + E.DEF}
        ma = np.mean([tilt[k] for k in E.ATT]); md = np.mean([tilt[k] for k in E.DEF])
        for k in E.ATT: tilt[k] -= ma
        for k in E.DEF: tilt[k] -= md
        t = E.Team.from_strength(f"AI{i+1}", s, tilt=tilt, chemistry=float(np.clip(rng.normal(0.85, 0.06), 0.6, 1)),
                                 familiarity=0.9)
        TL.best_fit_archetype(t, p)
        teams.append(t)
    return teams


def mid_strength(p, rank=10):
    return TMPL["true_net_strength_by_rank"][rank - 1] * p["rating_scale"]


def profile_team(name, s, tilt=None, level_split=0.0, tactic=None):
    """Team with a within-side profile tilt (recentred) and an optional attack-vs-defence level split."""
    t = {k: 0.0 for k in E.ATT + E.DEF}; t.update(tilt or {})
    ma = np.mean([t[k] for k in E.ATT]); md = np.mean([t[k] for k in E.DEF])
    for k in E.ATT: t[k] += -ma + level_split
    for k in E.DEF: t[k] += -md - level_split
    return E.Team.from_strength(name, s, tilt=t, tactic=copy.deepcopy(tactic) if tactic else E.Tactic(),
                                chemistry=0.85, familiarity=0.95)


def season(me, league, p, reps=600, seed=0, replace_idx=9, fam_path=None, chem_path=None, tactic_path=None,
           detail=False):
    """Expected points of `me` over 38 games (me replaces league[replace_idx]). Paths are per-game lists."""
    rng = np.random.default_rng(seed)
    opps = [t for i, t in enumerate(league) if i != replace_idx]
    fixtures = [(o, True) for o in opps] + [(o, False) for o in opps]
    pts = np.zeros(reps)
    agg = {"late_xga": 0.0, "led70": 0, "led70_won": 0, "led70_dropped": 0, "xg_for": 0.0, "xg_against": 0.0}
    for gi, (o, home) in enumerate(fixtures):
        if fam_path is not None: me.familiarity = fam_path[gi]
        if chem_path is not None: me.chemistry = chem_path[gi]
        if tactic_path is not None: me.tactic = tactic_path[gi]
        g, st = E.simulate_match(me, o, reps, rng, p, detail=True) if home else E.simulate_match(o, me, reps, rng, p, detail=True)
        i = 0 if home else 1
        mine, theirs = g[i], g[1 - i]
        res = np.where(mine > theirs, 3, np.where(mine == theirs, 1, 0))
        pts += res
        led = st["diff70"][i] > 0
        agg["late_xga"] += st["late_xg_against"][i].mean()
        agg["led70"] += int(led.sum()); agg["led70_won"] += int((led & (res == 3)).sum())
        agg["led70_dropped"] += int((led & (res < 3)).sum())
        agg["xg_for"] += st["xg"][i].mean(); agg["xg_against"] += st["xg"][1 - i].mean()
    out = dict(points=float(pts.mean()), se=float(pts.std() / np.sqrt(reps)),
               late_xga_per_match=agg["late_xga"] / 38,
               lead70_hold_rate=agg["led70_won"] / max(1, agg["led70"]),
               xg_for=agg["xg_for"] / 38, xg_against=agg["xg_against"] / 38)
    return out if detail else out["points"]


def fam_path(f0, f_full=0.95, tau=10.0, start=19):
    path = np.full(38, f_full)
    for g in range(start, 38):
        path[g] = f_full - (f_full - f0) * np.exp(-(g - start) / tau)
    return path


def chem_path(drop, base=0.85, tau=8.0, start=19):
    path = np.full(38, base)
    for g in range(start, 38):
        path[g] = base - drop * np.exp(-(g - start) / tau)
    return path


def familiarity_after_change(distance, current=0.95, a=0.30, b=0.55, floor=0.20):
    """Convex January cost: small tweaks are nearly free, wholesale changes are expensive."""
    return max(floor, current - (a * distance + b * distance ** 2))
