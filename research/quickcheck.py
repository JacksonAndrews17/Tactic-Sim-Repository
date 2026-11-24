import numpy as np, time
from engine_prototype import Team, simulate_match, P
rng=np.random.default_rng(1)
t0=time.time()
h=Team.from_strength("H",0.0); a=Team.from_strength("A",0.0)
g,st=simulate_match(h,a,40000,rng,detail=True)
print("goals/g %.2f  home %.2f away %.2f"%((g[0]+g[1]).mean(), g[0].mean(), g[1].mean()))
print("H/D/A %.3f %.3f %.3f"%((g[0]>g[1]).mean(), (g[0]==g[1]).mean(), (g[0]<g[1]).mean()))
print("shots/team %.2f  goals/shot %.3f  trans share %.2f  seq %.1f"%(st['shots'].mean(), (g.sum())/st['shots'].sum(), st['trans_shots'].sum()/st['shots'].sum(), st['seq'].mean()))
# slopes: attacker +x on all attacking phases
for x in (-0.3,0.3):
    hh=Team.from_strength("H",0.0,tilt={k:x for k in ("BU","PG","CR","FN","TR","SP")})
    g,st=simulate_match(hh,a,40000,rng,detail=True)
    print(x, "home goals %.3f shots %.2f conv %.3f"%(g[0].mean(), st['shots'][0].mean(), g[0].sum()/st['shots'][0].sum()))
print("time %.1fs"%(time.time()-t0))
