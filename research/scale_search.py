import json, numpy as np, pandas as pd
import engine_prototype as E
from pathlib import Path
OUT=Path("out"); tmpl=json.loads((OUT/"strength_template.json").read_text())
p=json.loads((OUT/"engine_params.json").read_text())
real=pd.read_csv(OUT/"points_by_position.csv")["mean_since_2015"].values
def league(rng, c, lead):
    teams=[]
    for i,s in enumerate(tmpl["true_net_strength_by_rank"]):
        tilt={k:rng.normal(0,0.08) for k in E.ATT+E.DEF}
        ma=np.mean([tilt[k] for k in E.ATT]); md=np.mean([tilt[k] for k in E.DEF])
        for k in E.ATT: tilt[k]-=ma
        for k in E.DEF: tilt[k]-=md
        teams.append(E.Team.from_strength(f"T{i}", s*c, tilt=tilt, chemistry=float(np.clip(rng.normal(0.85,0.06),0.6,1)), familiarity=0.9))
    return teams
for c in (1.15,1.25,1.35):
  for lead in (0.22,0.12):
    q=dict(p); q["lead_shift"]=lead
    Ps=[]; draws=[]
    for L in range(6):
        teams=league(np.random.default_rng(10+L),c,lead)
        pts,gf,ga=E.simulate_season(teams,150,np.random.default_rng(50+L),q)
        Ps.append(pts)
    Pm=np.vstack(Ps); curve=np.sort(Pm,axis=1)[:,::-1].mean(0)
    # draw rate: total points = 3*380 - draws
    dr=(3*380-Pm.sum(1)).mean()/380
    print(f"c={c} lead={lead} rmse={np.sqrt(np.mean((curve-real)**2)):.2f} top={curve[0]:.1f} 6th={curve[5]:.1f} 17th={curve[16]:.1f} bottom={curve[-1]:.1f} draw={dr:.3f}")
