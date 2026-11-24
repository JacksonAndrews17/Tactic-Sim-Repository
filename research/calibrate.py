"""
Tactic Simulator: calibration against real Premier League data.

Source: football-data.co.uk results as mirrored by github.com/datasets/football-datasets
(Premier League, 2000-01 to 2025-26, 380 matches per season, includes shots and shots on target).

Outputs (written to ./out):
  season_summary.csv        per-season goals, results split, shots, conversion
  points_by_position.csv    mean / sd / min / max points for each finishing position
  strength_template.json    net-strength template by rank, home advantage, goal baseline
  finish_matrix.csv         P(finish position | true strength rank), from simulation
  calibration_report.md     human-readable summary of every number above

Run:  python3 calibrate.py /path/to/rawdata
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import minimize

RAW = Path(sys.argv[1] if len(sys.argv) > 1 else "../rawdata")
OUT = Path(__file__).parent / "out"
OUT.mkdir(exist_ok=True)
rng = np.random.default_rng(42)

# ---------------------------------------------------------------- load
frames = []
for f in sorted(RAW.glob("season-*.csv")):
    code = f.stem.split("-")[1]
    df = pd.read_csv(f)
    df = df.dropna(subset=["FTHG", "FTAG"])
    df["season"] = f"20{code[:2]}-{code[2:]}"
    frames.append(df)
data = pd.concat(frames, ignore_index=True)
seasons = sorted(data["season"].unique())
assert all(len(data[data.season == s]) == 380 for s in seasons), "incomplete season"

# ---------------------------------------------------------------- 1. season summary
rows = []
for s in seasons:
    d = data[data.season == s]
    g = d.FTHG + d.FTAG
    shots = d.HS + d.AS
    sot = d.HST + d.AST
    rows.append(dict(
        season=s,
        goals_per_game=g.mean(),
        home_goals=d.FTHG.mean(), away_goals=d.FTAG.mean(),
        home_win=(d.FTR == "H").mean(), draw=(d.FTR == "D").mean(), away_win=(d.FTR == "A").mean(),
        shots_per_team=shots.mean() / 2, sot_per_team=sot.mean() / 2,
        goals_per_shot=g.sum() / shots.sum(), goals_per_sot=g.sum() / sot.sum(),
        nil_nil=((d.FTHG == 0) & (d.FTAG == 0)).mean(),
        five_plus_goals=(g >= 5).mean(),
    ))
summary = pd.DataFrame(rows)
summary.to_csv(OUT / "season_summary.csv", index=False, float_format="%.4f")

# ---------------------------------------------------------------- 2. final tables
def table(d):
    teams = sorted(set(d.HomeTeam) | set(d.AwayTeam))
    t = {k: dict(team=k, P=0, W=0, D=0, L=0, GF=0, GA=0, Pts=0) for k in teams}
    for r in d.itertuples():
        h, a, hg, ag = r.HomeTeam, r.AwayTeam, int(r.FTHG), int(r.FTAG)
        for side, gf, ga in ((h, hg, ag), (a, ag, hg)):
            t[side]["P"] += 1; t[side]["GF"] += gf; t[side]["GA"] += ga
            if gf > ga: t[side]["W"] += 1; t[side]["Pts"] += 3
            elif gf == ga: t[side]["D"] += 1; t[side]["Pts"] += 1
            else: t[side]["L"] += 1
    tb = pd.DataFrame(t.values())
    tb["GD"] = tb.GF - tb.GA
    tb = tb.sort_values(["Pts", "GD", "GF"], ascending=False).reset_index(drop=True)
    tb["pos"] = np.arange(1, len(tb) + 1)
    return tb

tables = {s: table(data[data.season == s]) for s in seasons}
pts = pd.DataFrame({s: tables[s].Pts.values for s in seasons}, index=range(1, 21))
# Note: Portsmouth 2009-10 (-9) and Middlesbrough 1996-97 deductions are not in the
# raw results; our tables are "points earned on the pitch", which is what we want.
pbp = pd.DataFrame(dict(mean=pts.mean(axis=1), sd=pts.std(axis=1), min=pts.min(axis=1), max=pts.max(axis=1)))
recent = [s for s in seasons if s >= "2015-16"]
pbp["mean_since_2015"] = pts[recent].mean(axis=1)
pbp.index.name = "position"
pbp.to_csv(OUT / "points_by_position.csv", float_format="%.2f")

# ---------------------------------------------------------------- 3. team strength fit (Poisson, per season)
def fit_poisson(d):
    teams = sorted(set(d.HomeTeam) | set(d.AwayTeam))
    idx = {t: i for i, t in enumerate(teams)}
    n = len(teams)
    hi = d.HomeTeam.map(idx).values; ai = d.AwayTeam.map(idx).values
    hg = d.FTHG.values.astype(float); ag = d.FTAG.values.astype(float)

    def nll(p):
        att = p[:n] - p[:n].mean(); dfn = p[n:2 * n] - p[n:2 * n].mean()
        mu0, home = p[-2], p[-1]
        lh = mu0 + home + att[hi] - dfn[ai]
        la = mu0 + att[ai] - dfn[hi]
        return -(hg * lh - np.exp(lh) + ag * la - np.exp(la)).sum()

    p0 = np.zeros(2 * n + 2); p0[-2] = np.log(1.35); p0[-1] = 0.2
    res = minimize(nll, p0, method="L-BFGS-B")
    p = res.x
    att = p[:n] - p[:n].mean(); dfn = p[n:2 * n] - p[n:2 * n].mean()
    return pd.DataFrame(dict(team=teams, att=att, dfn=dfn)), p[-2], p[-1]

fits = {}
for s in seasons:
    st, mu0, home = fit_poisson(data[data.season == s])
    st["net"] = st.att + st.dfn
    fits[s] = dict(strength=st, mu0=mu0, home=home)

home_adv = pd.Series({s: fits[s]["home"] for s in seasons})
mu0s = pd.Series({s: fits[s]["mu0"] for s in seasons})

# ---------------------------------------------------------------- 4. season simulator (Poisson)
def sim_seasons(att, dfn, mu0, home, n_sims, rng):
    """Double round robin. Returns points array (n_sims, n_teams)."""
    n = len(att)
    H, A = np.where(~np.eye(n, dtype=bool))
    lh = np.exp(mu0 + home + att[H] - dfn[A])
    la = np.exp(mu0 + att[A] - dfn[H])
    hg = rng.poisson(lh, size=(n_sims, len(H)))
    ag = rng.poisson(la, size=(n_sims, len(H)))
    hp = np.where(hg > ag, 3, np.where(hg == ag, 1, 0))
    ap = np.where(ag > hg, 3, np.where(hg == ag, 1, 0))
    P = np.zeros((n_sims, n))
    np.add.at(P.T, H, hp.T)
    np.add.at(P.T, A, ap.T)
    return P, (hg == ag).mean()

# Luck: spread of a team's points around its own expected points, holding strength fixed
luck_sd = []
draw_model = []
for s in seasons:
    st = fits[s]["strength"]
    P, dr = sim_seasons(st.att.values, st.dfn.values, fits[s]["mu0"], fits[s]["home"], 2000, rng)
    luck_sd.append(P.std(axis=0).mean())
    draw_model.append(dr)
luck_sd = float(np.mean(luck_sd))
draw_model = float(np.mean(draw_model))
draw_real = float(summary.draw.mean())

# ---------------------------------------------------------------- 5. strength template by rank
# In-sample fitted strengths include luck, so they overstate the true spread.
# Approach: average the rank-ordered fitted net strengths into a template, then find the
# shrink factor k such that simulating seasons from the shrunk template (with fresh luck)
# reproduces the real mean points-by-position curve.
cal_seasons = [s for s in seasons if s >= "2010-11"]   # modern era for the template
templ_att = np.mean([np.sort(fits[s]["strength"].att.values)[::-1] for s in cal_seasons], axis=0)
templ_dfn = np.mean([np.sort(fits[s]["strength"].dfn.values)[::-1] for s in cal_seasons], axis=0)
order = np.argsort([-fits[s]["strength"].net.values for s in cal_seasons], axis=1)
templ_net = np.mean([np.sort(fits[s]["strength"].net.values)[::-1] for s in cal_seasons], axis=0)
mu0_c = float(mu0s[cal_seasons].mean()); home_c = float(home_adv[[s for s in cal_seasons if s != "2020-21"]].mean())
target = pts[cal_seasons].mean(axis=1).values

def pos_curve(k, n_sims=3000, seed=7):
    r = np.random.default_rng(seed)
    att = templ_net * k / 2; dfn = templ_net * k / 2     # split net strength evenly
    P, _ = sim_seasons(att, dfn, mu0_c, home_c, n_sims, r)
    return np.sort(P, axis=1)[:, ::-1].mean(axis=0), P

ks = np.round(np.arange(0.80, 1.31, 0.02), 2)
errs = {k: float(np.sqrt(np.mean((pos_curve(k, 1500)[0] - target) ** 2))) for k in ks}
k_best = min(errs, key=errs.get)
curve, Pbest = pos_curve(k_best, 20000, seed=11)
true_net = templ_net * k_best

# Finish distribution by true strength rank (rank 1 = strongest squad)
ranks = np.argsort(np.argsort(-Pbest + rng.random(Pbest.shape) * 1e-6, axis=1), axis=1) + 1
finish = pd.DataFrame([[np.mean(ranks[:, i] == p) for p in range(1, 21)] for i in range(20)],
                      index=pd.Index(range(1, 21), name="strength_rank"), columns=range(1, 21))
finish.to_csv(OUT / "finish_matrix.csv", float_format="%.4f")
exp_pts = Pbest.mean(axis=0)
pts_sd_by_rank = Pbest.std(axis=0)

# Points value of strength: marginal expected points per +0.1 net strength for a midtable side
def exp_points_for(delta, rank_i=9, n_sims=6000):
    net = true_net.copy(); net[rank_i] += delta
    P, _ = sim_seasons(net / 2, net / 2, mu0_c, home_c, n_sims, np.random.default_rng(3))
    return P[:, rank_i].mean()
pts_per_01 = (exp_points_for(0.05) - exp_points_for(-0.05))

# Volume vs quality: how team strength splits into "more shots" vs "better shots"
ts_rows = []
for s in cal_seasons:
    d = data[data.season == s]
    st = fits[s]["strength"].set_index("team")
    for t in st.index:
        h = d[d.HomeTeam == t]; a = d[d.AwayTeam == t]
        sf = h.HS.sum() + a.AS.sum(); sa = h.AS.sum() + a.HS.sum()
        gf = h.FTHG.sum() + a.FTAG.sum(); ga = h.FTAG.sum() + a.FTHG.sum()
        ts_rows.append(dict(season=s, team=t, att=st.loc[t, "att"], dfn=st.loc[t, "dfn"],
                            sf=sf / 38, sa=sa / 38, conv_f=gf / sf, conv_a=ga / sa))
ts = pd.DataFrame(ts_rows)
vol_att = float(np.polyfit(ts.att, np.log(ts.sf), 1)[0])
qual_att = float(np.polyfit(ts.att, np.log(ts.conv_f), 1)[0])
vol_dfn = float(-np.polyfit(ts.dfn, np.log(ts.sa), 1)[0])
qual_dfn = float(-np.polyfit(ts.dfn, np.log(ts.conv_a), 1)[0])
shots_range = (float(ts.sf.quantile(0.05)), float(ts.sf.quantile(0.95)))
ts.to_csv(OUT / "team_seasons_shots.csv", index=False, float_format="%.4f")

# Global Dixon-Coles rho (low-score dependence) given each season's fitted rates
def dc_tau(x, y, lh, la, rho):
    t = np.ones_like(lh)
    t = np.where((x == 0) & (y == 0), 1 - lh * la * rho, t)
    t = np.where((x == 0) & (y == 1), 1 + lh * rho, t)
    t = np.where((x == 1) & (y == 0), 1 + la * rho, t)
    t = np.where((x == 1) & (y == 1), 1 - rho, t)
    return t
X, Y, LH, LA = [], [], [], []
for s in cal_seasons:
    d = data[data.season == s]; st = fits[s]["strength"].set_index("team")
    LH.append(np.exp(fits[s]["mu0"] + fits[s]["home"] + st.loc[d.HomeTeam, "att"].values - st.loc[d.AwayTeam, "dfn"].values))
    LA.append(np.exp(fits[s]["mu0"] + st.loc[d.AwayTeam, "att"].values - st.loc[d.HomeTeam, "dfn"].values))
    X.append(d.FTHG.values); Y.append(d.FTAG.values)
X, Y, LH, LA = map(np.concatenate, (X, Y, LH, LA))
rhos = np.arange(-0.25, 0.051, 0.005)
rho_best = float(rhos[np.argmax([np.log(np.clip(dc_tau(X, Y, LH, LA, r), 1e-9, None)).sum() for r in rhos])])

# Split-half reliability (real data): how much of a season's points is "real" vs luck
rel = []
for s in seasons:
    d = data[data.season == s].sort_values("Date")
    first, second = d.iloc[:190], d.iloc[190:]
    t1 = table(first).set_index("team"); t2 = table(second).set_index("team")
    j = t1.join(t2, lsuffix="_1", rsuffix="_2")
    rel.append(np.corrcoef(j.Pts_1 / j.P_1, j.Pts_2 / j.P_2)[0, 1])
split_half_r = float(np.mean(rel))

# Year-to-year persistence of club strength (teams present in consecutive seasons)
pairs = []
for s0, s1 in zip(seasons[:-1], seasons[1:]):
    a = fits[s0]["strength"].set_index("team").net; b = fits[s1]["strength"].set_index("team").net
    common = a.index.intersection(b.index)
    pairs += list(zip(a[common], b[common]))
pairs = np.array(pairs)
ar1 = float(np.polyfit(pairs[:, 0], pairs[:, 1], 1)[0])
ar1_resid_sd = float(np.std(pairs[:, 1] - np.polyval(np.polyfit(pairs[:, 0], pairs[:, 1], 1), pairs[:, 0])))
# promoted sides: fitted strength in their first season up
promoted = []
for s0, s1 in zip(seasons[:-1], seasons[1:]):
    new = set(fits[s1]["strength"].team) - set(fits[s0]["strength"].team)
    st = fits[s1]["strength"].set_index("team")
    promoted += [st.loc[t, "net"] for t in new]
promoted_mean, promoted_sd = float(np.mean(promoted)), float(np.std(promoted))

template = dict(
    source="Premier League 2010-11 to 2025-26, per-season Poisson fit, rank-averaged, shrunk to match real points-by-position",
    shrink_factor=float(k_best),
    log_goal_baseline_mu0=mu0_c,
    goals_per_team_baseline=float(np.exp(mu0_c)),
    home_advantage_log=home_c,
    home_advantage_goal_multiplier=float(np.exp(home_c)),
    true_net_strength_by_rank=[round(float(x), 4) for x in true_net],
    expected_points_by_rank=[round(float(x), 1) for x in exp_pts],
    luck_sd_points=round(luck_sd, 2),
    points_per_0p1_net_strength_midtable=round(float(pts_per_01), 2),
    poisson_draw_rate=round(draw_model, 4),
    real_draw_rate=round(draw_real, 4),
    split_half_reliability_ppg=round(split_half_r, 3),
    shot_volume_elasticity_att=round(vol_att, 3),
    shot_quality_elasticity_att=round(qual_att, 3),
    shot_volume_elasticity_def=round(vol_dfn, 3),
    shot_quality_elasticity_def=round(qual_dfn, 3),
    team_shots_per_game_p05_p95=[round(x, 1) for x in shots_range],
    dixon_coles_rho=rho_best,
    strength_ar1=round(ar1, 3),
    strength_ar1_resid_sd=round(ar1_resid_sd, 3),
    promoted_net_strength_mean=round(promoted_mean, 3),
    promoted_net_strength_sd=round(promoted_sd, 3),
)
(OUT / "strength_template.json").write_text(json.dumps(template, indent=2))

# ---------------------------------------------------------------- 6. report
def tier_prob(rank, lo, hi):
    return finish.loc[rank, lo:hi].sum()

lines = []
lines.append("# Calibration report (generated by calibrate.py)\n")
lines.append(f"Seasons analysed: {seasons[0]} to {seasons[-1]} ({len(seasons)} seasons, {len(data)} matches).\n")
lines.append("## League-wide match targets\n")
last10 = summary[summary.season >= "2016-17"]
for label, frame in (("All seasons", summary), ("Last 10 seasons (2016-17 on)", last10)):
    lines.append(f"**{label}:** goals/game {frame.goals_per_game.mean():.2f}, home win {frame.home_win.mean():.1%}, "
                 f"draw {frame.draw.mean():.1%}, away win {frame.away_win.mean():.1%}, shots/team {frame.shots_per_team.mean():.1f}, "
                 f"shots on target/team {frame.sot_per_team.mean():.1f}, goals/shot {frame.goals_per_shot.mean():.3f}, "
                 f"goals/SOT {frame.goals_per_sot.mean():.3f}, 0-0 {frame.nil_nil.mean():.1%}, 5+ goals {frame.five_plus_goals.mean():.1%}\n")
lines.append("\n| Season | Goals/g | Home W | Draw | Away W | Shots/team | Goals/shot |\n|---|---|---|---|---|---|---|")
for r in summary.itertuples():
    lines.append(f"| {r.season} | {r.goals_per_game:.2f} | {r.home_win:.1%} | {r.draw:.1%} | {r.away_win:.1%} | {r.shots_per_team:.1f} | {r.goals_per_shot:.3f} |")
lines.append("\n## Points by finishing position (points earned on the pitch, no deductions)\n")
lines.append("| Pos | Mean | SD | Min | Max | Mean since 2015-16 |\n|---|---|---|---|---|---|")
for p, r in pbp.iterrows():
    lines.append(f"| {p} | {r['mean']:.1f} | {r['sd']:.1f} | {r['min']:.0f} | {r['max']:.0f} | {r['mean_since_2015']:.1f} |")
lines.append("\n## Strength model\n")
lines.append(f"- Baseline goals per team per match (log-linear intercept): {np.exp(mu0_c):.3f}; home multiplier on goals: x{np.exp(home_c):.3f} (2010-11 on, excluding 2020-21).")
lines.append(f"- 2020-21 (no crowds) home multiplier: x{np.exp(home_adv['2020-21']):.3f}, vs x{np.exp(home_adv[[s for s in seasons if s != '2020-21']].mean()):.3f} in all other seasons.")
recent_home = [s for s in seasons if s >= "2021-22"]
lines.append(f"- Home multiplier since 2021-22 (post-COVID): x{np.exp(home_adv[recent_home].mean()):.3f}.")
lines.append(f"- Shrink factor that makes simulated tables match real ones: {k_best} (below 1 would mean the rank-averaged fitted strengths overstate the true spread; ~1.0 means the template can be used as is). RMSE of simulated vs real mean points by position: {errs[k_best]:.2f} pts.")
lines.append(f"- Pure luck SD of a team's season points with strength held fixed: {luck_sd:.1f} pts.")
lines.append(f"- Split-half reliability of points per game (first 190 matches vs last 190): r = {split_half_r:.2f}.")
lines.append(f"- Marginal value: +0.1 net strength is worth about {pts_per_01:.1f} points over a season for a midtable side.")
lines.append(f"- Independent Poisson draw rate: {draw_model:.1%} vs real {draw_real:.1%}: {'a Dixon-Coles style draw correction is needed' if draw_real - draw_model > 0.01 else 'no draw correction needed'}. Best global Dixon-Coles rho: {rho_best:+.3f}.")
lines.append(f"- Volume vs quality split of attacking strength: log(shots) slope {vol_att:.2f}, log(goals per shot) slope {qual_att:.2f} (sum {vol_att+qual_att:.2f}; 1.0 would mean the split fully explains goals).")
lines.append(f"- Same split for defensive strength: shots conceded {vol_dfn:.2f}, goals per shot conceded {qual_dfn:.2f}.")
lines.append(f"- Year-to-year persistence of club net strength: next = {ar1:.2f} x this season (residual SD {ar1_resid_sd:.2f}), n = {len(pairs)} club-season pairs.")
lines.append(f"- Newly promoted clubs, first season up: mean net strength {promoted_mean:+.2f} (SD {promoted_sd:.2f}), n = {len(promoted)}.")
lines.append(f"- Team shots per game, 5th to 95th percentile: {shots_range[0]:.1f} to {shots_range[1]:.1f}.")
lines.append("\n| Strength rank | True net strength | Expected pts | SD pts | Simulated mean pts at this position | Real mean pts at this position (2010-11 on) |\n|---|---|---|---|---|---|")
for i in range(20):
    lines.append(f"| {i+1} | {true_net[i]:+.3f} | {exp_pts[i]:.1f} | {pts_sd_by_rank[i]:.1f} | {curve[i]:.1f} | {target[i]:.1f} |")
lines.append("\n## How often does squad rank N hit its tier? (simulated, 20,000 seasons)\n")
lines.append("| Strength rank | Win league | Top 4 | Top 6 | Top 10 | Bottom 3 |\n|---|---|---|---|---|---|")
for rk in range(1, 21):
    lines.append(f"| {rk} | {tier_prob(rk,1,1):.1%} | {tier_prob(rk,1,4):.1%} | {tier_prob(rk,1,6):.1%} | {tier_prob(rk,1,10):.1%} | {tier_prob(rk,18,20):.1%} |")
(OUT / "calibration_report.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
