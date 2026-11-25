import json, sys, numpy as np, pandas as pd
import engine_prototype as E, tune_engine_lib as T
from pathlib import Path
OUT=Path("out"); p=json.loads((OUT/"engine_params.json").read_text())
real=pd.read_csv(OUT/"points_by_position.csv")["mean_since_2015"].values
for c in [float(x) for x in sys.argv[1:]]:
    Ps=[]
    for L in range(8):
        teams=T.league(np.random.default_rng(10+L), scale=c, best_fit=True, p=p)
        pts,_,_=E.simulate_season(teams,120,np.random.default_rng(50+L),p); Ps.append(pts)
    Pm=np.vstack(Ps); curve=np.sort(Pm,axis=1)[:,::-1].mean(0); dr=(3*380-Pm.sum(1)).mean()/380
    print(f"c={c} rmse={np.sqrt(np.mean((curve-real)**2)):.2f} 1st={curve[0]:.1f} 3rd={curve[2]:.1f} 6th={curve[5]:.1f} 10th={curve[9]:.1f} 17th={curve[16]:.1f} 20th={curve[-1]:.1f} draw={dr:.3f}")
