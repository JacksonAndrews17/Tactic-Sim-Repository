"""
Tune the prototype engine's global parameters to the real-data targets from calibrate.py,
then validate full seasons against real points-by-position.

Targets (last 10 PL seasons, 2016-17 to 2025-26, from out/calibration_report.md):
  shots per team 12.7, goals per shot 0.112, goals per game 2.83,
  home goal multiplier ~1.20-1.27, draw rate 23-25%,
  log-shots slope ~0.5 and log-conversion slope ~0.5 per unit of strength difference.

Run: python3 tune_engine.py
"""
import json
from pathlib import Path

import numpy as np

import engine_prototype as E

OUT = Path(__file__).parent / "out"
tmpl = json.loads((OUT / "strength_template.json").read_text())
TARGET = dict(shots=12.7, conv=0.112, home_mult=1.23)
rng = np.random.default_rng(2024)
N = 60000
ATT = E.ATT


def measure(p):
    h = E.Team.from_strength("H", 0.0); a = E.Team.from_strength("A", 0.0)
    g, st = E.simulate_match(h, a, N, np.random.default_rng(5), p, detail=True)
    shots = st["shots"].mean(); conv = g.sum() / st["shots"].sum()
    home_mult = g[0].mean() / g[1].mean()
    draw = (g[0] == g[1]).mean()
    res = dict(shots=shots, conv=conv, home_mult=home_mult, draw=draw,
               gpg=(g[0] + g[1]).mean(), hw=(g[0] > g[1]).mean(), aw=(g[0] < g[1]).mean())
    # slopes: tilt the attacker's attacking phases by +-0.25 (x changes by 0.5 in total)
    out = []
    for x in (-0.25, 0.25):
        hh = E.Team.from_strength("H", 0.0, tilt={k: x for k in ATT})
        g2, s2 = E.simulate_match(hh, a, N, np.random.default_rng(6), p, detail=True)
        out.append((s2["shots"][0].mean(), g2[0].sum() / s2["shots"][0].sum(), g2[0].mean()))
    res["vol_slope"] = np.log(out[1][0] / out[0][0]) / 0.5
    res["qual_slope"] = np.log(out[1][1] / out[0][1]) / 0.5
    res["goal_slope"] = np.log(out[1][2] / out[0][2]) / 0.5
    return res


_pp = OUT / "engine_params.json"
p = json.loads(_pp.read_text()) if _pp.exists() else dict(E.P)   # keep balanced coefficients
for _k, _v in E.P.items():
    p.setdefault(_k, _v)
for it in range(8):
    m = measure(p)
    print(f"iter {it}: shots {m['shots']:.2f} conv {m['conv']:.3f} gpg {m['gpg']:.2f} home x{m['home_mult']:.3f} "
          f"H/D/A {m['hw']:.3f}/{m['draw']:.3f}/{m['aw']:.3f} vol {m['vol_slope']:.2f} qual {m['qual_slope']:.2f} goals {m['goal_slope']:.2f}")
    p["n_seq"] *= (TARGET["shots"] / m["shots"]) ** 0.9
    p["xg"] *= (TARGET["conv"] / m["conv"]) ** 0.9
    p["sp_xg"] *= (TARGET["conv"] / m["conv"]) ** 0.9
    p["home"] *= (np.log(TARGET["home_mult"]) / np.log(m["home_mult"])) ** 0.8
    p["k"] *= (0.50 / m["vol_slope"]) ** 0.8
    p["q"] *= (0.52 / m["qual_slope"]) ** 0.8
m = measure(p)
print(f"final : shots {m['shots']:.2f} conv {m['conv']:.3f} gpg {m['gpg']:.2f} home x{m['home_mult']:.3f} "
      f"H/D/A {m['hw']:.3f}/{m['draw']:.3f}/{m['aw']:.3f} vol {m['vol_slope']:.2f} qual {m['qual_slope']:.2f} goals {m['goal_slope']:.2f}")
p["rating_scale"] = 0.90   # from scale_search2.py: best season-table fit with AI best-fit tactics
tuned = {k: round(float(v), 4) for k, v in p.items()}
(OUT / "engine_params.json").write_text(json.dumps(tuned, indent=2))

# ---- season validation: 20 template teams, neutral tactics, random archetype tilts and chemistry
ARCH = list(E.ARCHETYPES)

def league(rng, chem_sd=0.06, tilt_sd=0.08, scale=1.25, archetypes=True):
    teams = []
    for i, s in enumerate(np.array(tmpl["true_net_strength_by_rank"]) * scale):
        tilt = {k: rng.normal(0, tilt_sd) for k in ATT + E.DEF}
        # recentre tilts so the team's average stays at s/2
        mean_a = np.mean([tilt[k] for k in ATT]); mean_d = np.mean([tilt[k] for k in E.DEF])
        for k in ATT: tilt[k] -= mean_a
        for k in E.DEF: tilt[k] -= mean_d
        chem = float(np.clip(rng.normal(0.85, chem_sd), 0.6, 1.0))
        tac = E.ARCHETYPES[ARCH[rng.integers(len(ARCH))]] if archetypes else E.Tactic()
        teams.append(E.Team.from_strength(f"T{i+1}", s, tilt=tilt, tactic=tac, chemistry=chem, familiarity=0.9))
    return teams

n_leagues, n_per = 20, 200
all_pts = []
for L in range(n_leagues):
    import tune_engine_lib as TL
    teams = TL.league(np.random.default_rng(100 + L), scale=p["rating_scale"], best_fit=True, p=p)
    pts, gf, ga = E.simulate_season(teams, n_per, np.random.default_rng(200 + L), p)
    all_pts.append(pts)
P_ = np.vstack(all_pts)
sim_curve = np.sort(P_, axis=1)[:, ::-1].mean(axis=0)
real_curve = np.array([float(x) for x in
                       __import__("pandas").read_csv(OUT / "points_by_position.csv")["mean_since_2015"]])
rmse = float(np.sqrt(np.mean((sim_curve - real_curve) ** 2)))
print("\npos  sim   real(2015-16 on)")
for i in range(20):
    print(f"{i+1:>3} {sim_curve[i]:5.1f} {real_curve[i]:5.1f}")
print(f"RMSE {rmse:.2f} pts")
exp_by_rank = P_.mean(axis=0)
ranks = np.argsort(np.argsort(-P_ + np.random.default_rng(0).random(P_.shape) * 1e-6, axis=1), axis=1) + 1
draw_rate = float(((3 * 380 - P_.sum(axis=1)) / 380).mean())
print(f"league draw rate {draw_rate:.3f}")
summary = dict(match_level=m, season_rmse_vs_real=rmse, league_draw_rate=draw_rate,
               sim_points_by_position=[round(float(x), 1) for x in sim_curve],
               real_points_by_position_since_2015=[round(float(x), 1) for x in real_curve],
               p_title_rank1=float(np.mean(ranks[:, 0] == 1)),
               p_top6_rank6=float(np.mean(ranks[:, 5] <= 6)),
               p_relegated_rank20=float(np.mean(ranks[:, 19] >= 18)))
(OUT / "engine_validation.json").write_text(json.dumps(summary, indent=2, default=float))
print(json.dumps({k: v for k, v in summary.items() if k.startswith("p_")}, indent=2))
