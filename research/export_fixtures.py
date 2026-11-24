"""
Parity fixtures for the TypeScript port. Each case is a fully specified matchup (ratings,
tactics, situational sliders, chemistry, familiarity, bench gap); the Python engine's mean
outcomes over 40,000 replays are the expected values. The TS test runs the same inputs and
must land within tolerance (different PRNG, so compare distributions, not single matches).

Run: python3 export_fixtures.py   -> out/parity_fixtures.json
"""
import copy
import json
from dataclasses import asdict

import numpy as np

import engine_prototype as E
import lab_common as C

p = C.params()
N = 40000


def team(name, s, tilt=None, tactic=None, chem=0.85, fam=0.9, bench=0.15):
    t = E.Team.from_strength(name, s, tilt=tilt, tactic=copy.deepcopy(tactic) if tactic else E.Tactic(),
                             chemistry=chem, familiarity=fam, bench_gap=bench)
    return t


PACE = dict(TR=0.18, RD=0.18, PR=0.12, BU=-0.15, CR=-0.10, MB=-0.10)
TECH = dict(BU=0.18, PG=0.12, CR=0.10, TR=-0.18, RD=-0.18, PR=-0.06)
SOLID = dict(BX=0.15, MB=0.12, GK=0.05, PR=-0.12)
HIGH = E.Tactic(0.5, 0.6, 0.5, 0.85, 0.85, 0.7)
DIRECT = E.Tactic(0.85, 0.6, 0.6, 0.5, 0.8, 0.4)
LOW = E.Tactic(0.75, 0.55, 0.4, 0.15, 0.15, 0.2)
PROTECT = E.Tactic(0.45, 0.7, 0.55, 0.85, 0.75, 0.8, lead_mode=-1.0, lead_from=70)
CASES = {
    "equal_neutral": (team("H", 0.0), team("A", 0.0)),
    "strong_vs_weak": (team("H", 0.9), team("A", -0.7)),
    "weak_home_vs_strong": (team("H", -0.7), team("A", 0.9)),
    "high_press_vs_technical": (team("H", 0.0, PACE, HIGH), team("A", 0.0, TECH, E.Tactic(0.15, 0.4, 0.55, 0.6, 0.6, 0.6))),
    "direct_vs_slow_high_line": (team("H", 0.0, PACE, DIRECT), team("A", 0.0, TECH, HIGH)),
    "wide_vs_low_block": (team("H", 0.0, {"CR": 0.15}, E.Tactic(0.5, 0.5, 0.9, 0.5, 0.5, 0.45)), team("A", 0.0, SOLID, LOW)),
    "disconnected_block": (team("H", 0.0), team("A", 0.0, None, E.Tactic(0.5, 0.6, 0.5, 0.85, 0.15, 0.7))),
    "attack_team_protecting": (team("H", 0.0, dict(CR=0.15, FN=0.1, PR=0.18, BX=-0.15, MB=-0.1), PROTECT), team("A", 0.0)),
    "low_familiarity": (team("H", 0.0, fam=0.25), team("A", 0.0)),
    "low_chemistry": (team("H", 0.0, chem=0.5), team("A", 0.0)),
    "heavy_load_thin_bench": (team("H", 0.0, None, E.ARCHETYPES["Gegenpress"], bench=0.35), team("A", 0.0)),
    "archetype_derby": (team("H", 0.3, None, E.ARCHETYPES["Control possession"]), team("A", 0.2, None, E.ARCHETYPES["Fluid counter"])),
}

out = {"engine_version": "0.5", "replays": N, "params": p, "cases": {}}
for name, (h, a) in CASES.items():
    g, st = E.simulate_match(h, a, N, np.random.default_rng(2024), p, detail=True)
    out["cases"][name] = dict(
        home=dict(ratings=h.ratings, tactic=asdict(h.tactic), chemistry=h.chemistry, familiarity=h.familiarity, bench_gap=h.bench_gap),
        away=dict(ratings=a.ratings, tactic=asdict(a.tactic), chemistry=a.chemistry, familiarity=a.familiarity, bench_gap=a.bench_gap),
        expected=dict(home_goals=float(g[0].mean()), away_goals=float(g[1].mean()),
                      home_shots=float(st["shots"][0].mean()), away_shots=float(st["shots"][1].mean()),
                      home_xg=float(st["xg"][0].mean()), away_xg=float(st["xg"][1].mean()),
                      home_win=float((g[0] > g[1]).mean()), draw=float((g[0] == g[1]).mean()), away_win=float((g[0] < g[1]).mean())),
        tolerance=dict(goals_abs=0.04, shots_rel=0.03, xg_rel=0.04, result_abs=0.015))
    e = out["cases"][name]["expected"]
    print(f"{name:28s} goals {e['home_goals']:.2f}-{e['away_goals']:.2f} shots {e['home_shots']:.1f}-{e['away_shots']:.1f} "
          f"H/D/A {e['home_win']:.3f}/{e['draw']:.3f}/{e['away_win']:.3f}")
(C.OUT / "parity_fixtures.json").write_text(json.dumps(out, indent=2))
