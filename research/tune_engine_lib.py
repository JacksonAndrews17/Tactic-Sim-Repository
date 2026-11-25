import numpy as np, json
from pathlib import Path
import engine_prototype as E
ATT=E.ATT
tmpl=json.loads((Path(__file__).parent/"out"/"strength_template.json").read_text())
ARCH = list(E.ARCHETYPES)

def best_fit_archetype(team, p=None, n=1500, seed=0):
    """AI picks the archetype with the best goal difference vs an average opponent."""
    p = p or E.P
    avg = E.Team.from_strength("avg", 0.0)
    best, best_gd = None, -9
    for name, tac in E.ARCHETYPES.items():
        team.tactic = tac
        g1 = E.simulate_match(team, avg, n, np.random.default_rng(seed), p)
        g2 = E.simulate_match(avg, team, n, np.random.default_rng(seed + 1), p)
        gd = (g1[0] - g1[1]).mean() + (g2[1] - g2[0]).mean()
        if gd > best_gd:
            best, best_gd = name, gd
    team.tactic = E.ARCHETYPES[best]
    return best


def league(rng, chem_sd=0.06, tilt_sd=0.08, scale=1.25, archetypes=True, best_fit=False, p=None):
    teams = []
    for i, s in enumerate(np.array(tmpl["true_net_strength_by_rank"]) * scale):
        tilt = {k: rng.normal(0, tilt_sd) for k in ATT + E.DEF}
        # recentre tilts so the team's average stays at s/2
        mean_a = np.mean([tilt[k] for k in ATT]); mean_d = np.mean([tilt[k] for k in E.DEF])
        for k in ATT: tilt[k] -= mean_a
        for k in E.DEF: tilt[k] -= mean_d
        chem = float(np.clip(rng.normal(0.85, chem_sd), 0.6, 1.0))
        tac = E.ARCHETYPES[ARCH[rng.integers(len(ARCH))]] if archetypes else E.Tactic()
        t = E.Team.from_strength(f"T{i+1}", s, tilt=tilt, tactic=tac, chemistry=chem, familiarity=0.9)
        if best_fit:
            best_fit_archetype(t, p)
        teams.append(t)
    return teams

