"""
Player progression model: continuous (every matchday plus weekly off-season ticks), driven by
age, minutes, performance and system fit, with noise, breakouts, stagnation and late bloomers.
This is the reference for src/engine/development.ts. Validated against the age-curve research
in docs/sources.md (overall peak 25 to 27, physical earlier, mental later, defenders and keepers
declining slowest).

Rates are attribute points per year on the 1-20 scale, applied in 52 ticks per year
(38 matchdays + 14 off-season weeks).

Run: python3 progression_model.py   (under a minute). Writes out/progression_model.md and .json
"""
import json
from pathlib import Path

import numpy as np

OUT = Path(__file__).parent / "out"
rng = np.random.default_rng(11)

# base yearly drift by age (knots), per attribute group
CURVES = {
    "physical":  ([16, 19, 22, 24, 26, 28, 30, 32, 34, 36], [1.2, 1.0, 0.5, 0.15, -0.05, -0.30, -0.55, -0.85, -1.10, -1.40]),
    "technical": ([16, 19, 22, 25, 27, 29, 31, 33, 35, 37], [1.4, 1.1, 0.6, 0.2, 0.0, -0.15, -0.35, -0.60, -0.90, -1.10]),
    "mental":    ([16, 19, 22, 25, 28, 30, 32, 34, 36, 38], [0.9, 0.8, 0.6, 0.4, 0.2, 0.05, -0.05, -0.25, -0.45, -0.60]),
}
GROUPS = list(CURVES)
WEIGHTS = np.array([0.30, 0.40, 0.30])       # overall = weighted mean of groups (outfield)
TICKS = 52


def drift(age, group, late_dev):
    knots, vals = CURVES[group]
    shift = np.where(late_dev & (group != "physical"), 2.0, 0.0)   # late developers peak ~2 years later
    return np.interp(age - shift, knots, vals)


def simulate(n=6000, start_age=17, seasons=20, coaching=1.0, fit_override=None, share_override=None, seed=11):
    r = np.random.default_rng(seed)
    G = np.stack([r.normal(9.0, 1.3, n) for _ in GROUPS], axis=1)          # group means on 1-20
    PA = np.clip(r.normal(63, 9, n) + (r.random(n) < 0.02) * r.uniform(10, 20, n), 40, 97)  # potential, 0-100
    late_dev = r.random(n) < 0.06
    fit_time = np.zeros(n); bonus_used = np.zeros((n, 3))
    hist_overall = np.zeros((seasons + 1, n)); hist_groups = np.zeros((seasons + 1, n, 3))
    hist_overall[0] = (G @ WEIGHTS) * 5; hist_groups[0] = G
    for yr in range(seasons):
        age0 = start_age + yr
        overall = (G @ WEIGHTS) * 5
        # season context: minutes share and average match rating (stand-ins for the real game state)
        if share_override is not None:
            share = np.full(n, share_override)
        else:
            age_term = np.interp(age0, [17, 19, 21, 23, 26, 30, 33, 36], [-0.35, -0.2, -0.05, 0.05, 0.12, 0.08, -0.05, -0.2])
            share = np.clip(0.45 + 0.02 * (overall - overall.mean()) + age_term + r.normal(0, 0.18, n), 0, 1)
        rating = 6.75 + 0.3 * (share - 0.5) + r.normal(0, 0.22, n)
        fit_ok = (age0 >= 27) & (share >= 0.6) & (rating >= 7.0) & (r.random(n) < 0.5) if fit_override is None \
            else np.full(n, fit_override)
        shock = r.normal(0, 0.35, (n, 3))                                    # season-level development shock
        breakout = (age0 <= 23) & (r.random(n) < 0.05)
        stagnate = (age0 <= 22) & (r.random(n) < 0.08)
        PA = np.where(stagnate, PA - r.uniform(4, 12, n), PA)
        for t in range(TICKS):
            age = age0 + t / TICKS
            matchday = t < 38
            overall = (G @ WEIGHTS) * 5
            gap = np.clip((PA - overall) / 15, 0, 1) ** 0.7
            m_young = 0.35 + 0.65 * np.minimum(1, share / 0.5)
            m_old = 0.7 + 0.3 * np.minimum(1, share / 0.5)
            m = np.where(age < 24, m_young, m_old)
            for gi, g in enumerate(GROUPS):
                d = drift(age, g, late_dev)
                pos = np.maximum(d, 0) * gap * m * coaching
                neg = np.minimum(d, 0) * (1.1 - 0.25 * np.minimum(1, share / 0.6))
                perf = np.where(matchday & (share >= 0.25) & (g != "physical"),
                                np.clip(0.6 * (rating - 6.75), -0.4, 0.5) * 52 / 38, 0)
                fit_b = np.where(fit_ok & (fit_time >= 0.5) & (fit_time <= 3.0) & (g != "physical")
                                 & (bonus_used[:, gi] < 1.0), 0.35, 0)
                bonus_used[:, gi] += fit_b / TICKS
                extra = np.where(breakout & (g != "mental"), 1.0, 0)
                delta = (pos + neg + perf + fit_b + extra + shock[:, gi]) / TICKS + r.normal(0, 0.03, n)
                G[:, gi] = np.clip(G[:, gi] + delta, 1, 20)
            fit_time = np.where(fit_ok, fit_time + 1 / TICKS, np.maximum(0, fit_time - 2 / TICKS))
        hist_overall[yr + 1] = (G @ WEIGHTS) * 5; hist_groups[yr + 1] = G
    return hist_overall, hist_groups


H, HG = simulate()
ages = np.arange(17, 38)
mean_overall = H.mean(axis=1)
mean_groups = HG.mean(axis=1)
peak_overall = int(ages[np.argmax(mean_overall)])
peaks = {g: int(ages[np.argmax(mean_groups[:, i])]) for i, g in enumerate(GROUPS)}
yoy = np.diff(H, axis=0)                               # season-on-season change, ages 17->18 ... 36->37
bands = {"17-20": (17, 20), "21-24": (21, 24), "25-28": (25, 28), "29-31": (29, 31), "32-35": (32, 35)}
improve = {b: float((yoy[(ages[:-1] >= lo) & (ages[:-1] <= hi)] > 0.5).mean()) for b, (lo, hi) in bands.items()}
avg_change = {b: float(yoy[(ages[:-1] >= lo) & (ages[:-1] <= hi)].mean()) for b, (lo, hi) in bands.items()}

# minutes matter for young players: age 18 to 21 with 10% vs 70% of minutes
lo_min, _ = simulate(n=3000, start_age=18, seasons=3, share_override=0.10, seed=21)
hi_min, _ = simulate(n=3000, start_age=18, seasons=3, share_override=0.70, seed=21)
young_minutes = dict(low_minutes_gain=float((lo_min[3] - lo_min[0]).mean()),
                     high_minutes_gain=float((hi_min[3] - hi_min[0]).mean()))
# late bloom: a 29-year-old regular in a system that suits him for three seasons, vs not
fit_y, _ = simulate(n=3000, start_age=29, seasons=3, fit_override=True, share_override=0.8, seed=31)
fit_n, _ = simulate(n=3000, start_age=29, seasons=3, fit_override=False, share_override=0.8, seed=31)
late = dict(three_season_change_with_fit=float((fit_y[3] - fit_y[0]).mean()),
            three_season_change_without=float((fit_n[3] - fit_n[0]).mean()),
            share_improving_with_fit=float(((fit_y[3] - fit_y[0]) > 0).mean()),
            share_improving_without=float(((fit_n[3] - fit_n[0]) > 0).mean()))

summary = dict(peak_age_overall=peak_overall, peak_age_by_group=peaks,
               share_improving_by_age_band=improve, mean_change_by_age_band=avg_change,
               young_minutes_effect_3_seasons=young_minutes, late_bloom_3_seasons=late,
               mean_overall_by_age={int(a): round(float(v), 2) for a, v in zip(ages, mean_overall)})
(OUT / "progression_model.json").write_text(json.dumps(summary, indent=2))
lines = ["# Progression model validation (generated by progression_model.py)\n",
         "6,000 simulated outfield players from age 17 to 37, development applied in 52 ticks a year. "
         "Overall is on a 0-100 scale (5 x the weighted mean of the 1-20 attribute groups).\n",
         f"- Peak age, overall: **{peak_overall}**. By group: physical {peaks['physical']}, technical {peaks['technical']}, mental {peaks['mental']}.",
         f"- Young players need minutes: from 18 to 21, players with 10% of minutes gain {young_minutes['low_minutes_gain']:+.1f} overall; with 70% they gain {young_minutes['high_minutes_gain']:+.1f}.",
         f"- Late bloom: a 29-year-old regular in a system that suits him changes by {late['three_season_change_with_fit']:+.1f} over three seasons "
         f"({late['share_improving_with_fit']:.0%} improve) vs {late['three_season_change_without']:+.1f} without that fit ({late['share_improving_without']:.0%} improve).\n",
         "| Age band | Mean change per season | Share improving by more than 0.5 |", "|---|---|---|"]
for b in bands:
    lines.append(f"| {b} | {avg_change[b]:+.2f} | {improve[b]:.0%} |")
lines.append("\n| Age | Mean overall |\n|---|---|")
for a, v in zip(ages, mean_overall):
    lines.append(f"| {a} | {v:.1f} |")
(OUT / "progression_model.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines[:8]))
