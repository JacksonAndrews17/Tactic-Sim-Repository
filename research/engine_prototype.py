"""
Tactic Simulator: reference match engine prototype (Python, vectorised). Version 0.5.

Purpose: prove that a phase-based engine where tactics genuinely matter can still
reproduce real Premier League numbers. The production engine (TypeScript) ports these
mechanics and must keep passing the same calibration targets (docs/03-match-engine.md).

Model in one paragraph
----------------------
A match is 9 segments of 10 minutes. In each segment each team gets a number of
attacking sequences. A sequence must pass three gates: Build-up (vs opponent press),
Progression (vs opponent mid-block / line height), Chance creation (vs opponent box
defence / low block). Passing all three yields a shot whose goal probability depends on
chance quality and finishing vs goalkeeping. Failing Build-up against a press is a HIGH
turnover that hands the opponent a transition (skips to the final gate, better xG,
contested by rest defence). Set pieces add a small independent stream.

Situational sliders (lead / trail / level, each with a start minute) shift the tactic
during the match. They cost no familiarity, but the further they pull a team from its
normal style the more unstable it becomes, and whether e.g. sitting deep works depends
on the squad's profile. Press and tempo cause late fatigue; substitutions from 60'
refresh legs at the cost of bench quality. Chemistry and familiarity hit
coordination-heavy actions more than individual ones.

Ratings are in "net strength" units where 0 = league average (a team of net strength s
has every phase rating = s/2, times rating_scale when built from the template).
"""
from dataclasses import dataclass, field

import numpy as np

ATT = ("BU", "PG", "CR", "FN", "TR", "SP")   # build-up, progression, creation, finishing, transition, set-piece attack
DEF = ("PR", "MB", "BX", "GK", "RD", "SD")   # pressing, mid-block, box defence, goalkeeping, rest defence/recovery, set-piece defence
SLIDERS = ("directness", "tempo", "width", "engagement", "line", "counterpress")

# Situational target shapes, in slider order (dir, tempo, width, engagement, line, counterpress).
# A situational slider pulls the tactic toward its target by its intensity, so a team whose
# normal style is already close to the target barely changes (and barely destabilises).
PROTECT_T = np.array([0.65, 0.20, 0.40, 0.10, 0.20, 0.10])   # drop deep, slow down, clear lines
PUSH_T = np.array([0.70, 0.85, 0.70, 0.85, 0.80, 0.80])      # go for it: quicker, higher, more bodies forward
MAX_SHIFT = 1.6                                               # normaliser for instability


@dataclass
class Tactic:
    directness: float = 0.5    # 0 patient short build-up ... 1 long and direct
    tempo: float = 0.5         # speed of play
    width: float = 0.5         # 0 narrow ... 1 wide
    engagement: float = 0.5    # line of engagement: 0 low block ... 1 high press
    line: float = 0.5          # defensive line height: 0 deep ... 1 very high
    counterpress: float = 0.5  # 0 regroup ... 1 counter-press
    # situational sliders: free to change, effect depends on profile and philosophy distance
    lead_mode: float = 0.0     # -1 protect the lead ... 0 keep playing your way ... +1 push for more
    lead_from: int = 70
    trail_mode: float = 0.5    # 0 stay patient ... 1 all-out attack
    trail_from: int = 70
    level_mode: float = 0.0    # -1 settle for the point ... +1 go for the win
    level_from: int = 80

    def as_array(self):
        return np.array([self.directness, self.tempo, self.width, self.engagement, self.line, self.counterpress])


@dataclass
class Team:
    name: str
    ratings: dict                          # phase rating per key in ATT + DEF
    tactic: Tactic = field(default_factory=Tactic)
    chemistry: float = 0.85                # squad chemistry 0..1 (who has played with whom)
    familiarity: float = 0.9               # tactical familiarity 0..1 (how well the system is drilled)
    bench_gap: float = 0.15                # how much weaker the substitutes are, rating units per player

    @staticmethod
    def from_strength(name, s, tilt=None, tactic=None, chemistry=0.85, familiarity=0.9, bench_gap=0.15):
        r = {k: s / 2 for k in ATT + DEF}
        for k, v in (tilt or {}).items():
            r[k] += v
        return Team(name, r, tactic or Tactic(), chemistry, familiarity, bench_gap)


def _t(d, t, w, e, l, c, lead, trail, level, lead_from=70, trail_from=70, level_from=80):
    return Tactic(d, t, w, e, l, c, lead, lead_from, trail, trail_from, level, level_from)


# AI tactical archetypes (loosely mirroring FM27's preset styles), with situational defaults.
ARCHETYPES = {
    "Gegenpress":          _t(0.55, 0.80, 0.50, 0.90, 0.80, 0.90, -0.2, 0.8, 0.3),
    "Control possession":  _t(0.15, 0.40, 0.55, 0.65, 0.65, 0.65, -0.4, 0.6, 0.2),
    "Vertical possession": _t(0.35, 0.65, 0.50, 0.70, 0.70, 0.70, -0.3, 0.7, 0.2),
    "Wing play":           _t(0.50, 0.55, 0.90, 0.50, 0.50, 0.45, -0.5, 0.7, 0.1),
    "Direct":              _t(0.90, 0.60, 0.65, 0.45, 0.40, 0.35, -0.6, 0.7, 0.0),
    "Fluid counter":       _t(0.65, 0.70, 0.45, 0.30, 0.35, 0.30, -0.6, 0.6, 0.0),
    "Low block counter":   _t(0.75, 0.55, 0.40, 0.10, 0.15, 0.15, -0.8, 0.5, -0.3),
    "Balanced":            _t(0.50, 0.50, 0.50, 0.50, 0.50, 0.50, -0.5, 0.6, 0.0),
}

# Values are the tuned output of the data pipeline (out/engine_params.json). Meaning of each
# term: docs/03-match-engine.md section 4.
P = dict(
    n_seq=5.2467, b1=1.3, b2=0.45, b3=-0.85, bT=-0.15, k=0.2627, xg=0.1099, q=0.43, xg_trans=1.35,
    sp_n=0.833, sp_p=0.42, sp_xg=0.0778, home=0.1604, hi_to=0.3, hi_to_press=0.0715, mid_counter=0.12,
    press_eff=0.55, beat_press=0.35, gap=0.6, compact=1.6289, behind=0.6, low_block=0.4, width_vol=0.3,
    width_q=0.2285, narrow_prog=0.2, dir_gain=0.1418, tempo_gain=0.1816, narrow_vs_low=0.3, dir_ret=0.45,
    dir_skip=0.65, tempo_n=0.25, tempo_ret=0.2, cp_regain=0.3, cp_risk=0.4689, fatigue=0.35, chem=1.0,
    fam=1.6, fit=3.0, rating_scale=0.9, line_counter=0.4, inst=0.4, commit_n=0.25, commit_x3=0.25,
    commit_risk=0.5, sub_relief=0.4, state_shift=0.15, kill_game=0.15, low_block_fit=0.6,
)


def _sig(x):
    return 1.0 / (1.0 + np.exp(-x))


def _vec(team, keys):
    return np.array([team.ratings[k] for k in keys])


def _subs_on(m0):
    """Substitutes on the pitch by the start of a 10-minute segment (5 changes from 60')."""
    return 0 if m0 < 60 else (2 if m0 < 70 else (4 if m0 < 80 else 5))


def simulate_match(home: Team, away: Team, n: int, rng, p=P, detail=False):
    """Simulate n independent replays of one fixture. Returns goals (2, n) and optionally stats."""
    teams = (home, away)
    A0 = [_vec(t, ATT) for t in teams]
    D0 = [_vec(t, DEF) for t in teams]
    At = [x - x.mean() for x in A0]           # squad profile (fit is about profile, not level)
    Dt = [x - x.mean() for x in D0]
    T = [t.tactic.as_array() for t in teams]
    coord0 = [p["chem"] * (1 - t.chemistry) * 0.5 + p["fam"] * (1 - t.familiarity) * 0.5 for t in teams]
    fit = p["fit"]

    goals = np.zeros((2, n), dtype=int)
    keys = ("seq", "shots", "xg", "hi_to_won", "trans_shots", "late_xg_against", "protect_minutes", "diff70")
    stats = {k: np.zeros((2, n)) for k in keys}

    for seg in range(9):
        m0 = seg * 10
        late = float(np.clip((m0 - 60) / 20, 0, 1))
        diff = goals[0] - goals[1]
        if m0 == 70:
            stats["diff70"][0] = diff; stats["diff70"][1] = -diff
        eff, inst, commit, prot = [None, None], [None, None], [None, None], [None, None]
        for t in (0, 1):
            tac = teams[t].tactic
            sd = diff if t == 0 else -diff
            lead, trail, lvl = sd > 0, sd < 0, sd == 0
            pi = np.zeros(n); pu = np.zeros(n)
            if m0 >= tac.lead_from:
                if tac.lead_mode < 0: pi += np.where(lead, -tac.lead_mode, 0.0)
                else: pu += np.where(lead, tac.lead_mode, 0.0)
            if m0 >= tac.trail_from:
                pu += np.where(trail, tac.trail_mode, 0.0)
            if m0 >= tac.level_from:
                if tac.level_mode < 0: pi += np.where(lvl, -0.7 * tac.level_mode, 0.0)
                else: pu += np.where(lvl, 0.7 * tac.level_mode, 0.0)
            base = T[t][:, None]
            pi_c = np.minimum(pi, 1.0); pu_c = np.minimum(pu, 1.0)
            e = np.clip(base + pi_c * (PROTECT_T[:, None] - base) + pu_c * (PUSH_T[:, None] - base), 0, 1)
            eff[t] = e
            # instability: the further from the drilled style, the less coordinated
            inst[t] = p["inst"] * np.abs(e - base).sum(axis=0) / MAX_SHIFT
            commit[t] = pu - pi
            prot[t] = pi
            stats["protect_minutes"][t] += 10 * (pi > 0)
        load = [np.maximum(0.0, 0.6 * e[3] + 0.3 * e[1] + 0.3 * e[5] - 0.6) for e in eff]
        relief = 1 - p["sub_relief"] * (m0 >= 60)
        bench = [teams[t].bench_gap * _subs_on(m0) / 11 for t in (0, 1)]

        for a in (0, 1):
            d = 1 - a
            dirn, tempo, width, _, line_a, cp_a = eff[a]
            _, tempo_d, _, eng_d, line_d, cp_d = eff[d]
            A = A0[a] - bench[a]; D = D0[d] - bench[d]
            BU, PG, CR, FN, TR, SP = A
            PR, MB, BX, GK, RD, SD = D
            h = p["home"] if a == 0 else -p["home"]
            # natural game-state behaviour from half-time: leaders take fewer risks, trailers more
            sc = p["state_shift"] * np.sign(diff if a == 0 else -diff) * (m0 >= 45)
            fat_d = p["fatigue"] * load[d] * late * relief
            fat_a = p["fatigue"] * load[a] * late * relief
            PR_eff = PR - fat_d; RD_eff = RD - fat_d
            ca = coord0[a] + inst[a]; cd = coord0[d] + inst[d]

            n_seq = (p["n_seq"] * (1 + p["tempo_n"] * (tempo + tempo_d - 1))
                     * (1 + p["commit_n"] * commit[a]) * (1 + 0.5 * p["commit_n"] * prot[d]) * (1 - 0.5 * sc)
                     # game management: a team protecting a lead slows the whole game down
                     * (1 - p.get("kill_game", 0.0) * np.maximum(prot[a], prot[d])))
            seq = rng.poisson(np.maximum(n_seq, 0.1))

            disconnect = np.maximum(0.0, eng_d - line_d - 0.15)
            # Gate 1: build-up vs press
            press_bite = (np.maximum(0.0, 1 + fit * (Dt[d][0] - fat_d)) * np.maximum(0.0, 1 - 1.5 * disconnect)
                          * np.maximum(0.0, 1 - 2 * cd))
            press_term = p["press_eff"] * (eng_d - 0.5) * (1 - p["dir_skip"] * dirn) * press_bite
            ret = np.where(dirn < 0.5,
                           p["dir_ret"] * (0.5 - dirn) * max(0.0, 1 + fit * At[a][0]),
                           -p["dir_ret"] * (dirn - 0.5) * max(0.0, 1 - fit * At[a][4]))
            x1 = p["b1"] + p["k"] * (BU - PR_eff + h) - press_term + ret - p["tempo_ret"] * (tempo - 0.5) - ca
            g1 = rng.binomial(seq, _sig(x1)); fail1 = seq - g1
            # Gate 2: progression
            gaps = p["gap"] * disconnect
            x2 = (p["b2"] + p["k"] * (PG - MB + h) - p["compact"] * (line_d - 0.5) * np.maximum(0.0, 1 - 2 * cd)
                  + p["beat_press"] * np.maximum(0.0, eng_d - 0.5) + gaps + 0.5 * cd
                  + 0.5 * ret - p["tempo_ret"] * (tempo - 0.5) - ca
                  + p["tempo_gain"] * (tempo - 0.5) * max(0.0, 1 + fit * At[a][1])
                  + p["narrow_prog"] * (0.5 - width) * max(0.0, 1 + fit * At[a][1]) - 0.5 * sc)
            g2 = rng.binomial(g1, _sig(x2)); fail2 = g1 - g2
            # Gate 3: chance creation
            exposure = (p["behind"] * np.maximum(0.0, line_d - 0.45) * np.maximum(0.0, 1 + 1.5 * fit * (At[a][4] - Dt[d][4] + fat_d))
                        * (1 + np.maximum(0.0, line_d - eng_d)))
            width_gain = p["width_vol"] * (width - 0.5) * max(0.0, 1 + fit * (At[a][2] - Dt[d][2]))
            direct_gain = 0.5 * (dirn - 0.5) * (line_d - 0.5) * 2 * np.maximum(0.0, 1 + fit * (At[a][4] - Dt[d][4] + fat_d))
            # a deep block only works if the defenders can defend the box (BX, MB profile)
            block_q = p["low_block"] + p.get("low_block_fit", 0.0) * fit * 0.5 * (Dt[d][2] + Dt[d][1])
            low = block_q * np.maximum(0.0, 0.5 - line_d) * (1 + p["narrow_vs_low"] * 2 * (0.5 - width))
            x3 = (p["b3"] + p["k"] * (CR - BX + h) + exposure + 0.5 * gaps - low + width_gain + direct_gain
                  - 0.5 * ca + 0.5 * inst[d] + p["commit_x3"] * commit[a] - sc
                  + p["dir_gain"] * (dirn - 0.5) * max(0.0, 1 + fit * At[a][4])
                  + 0.5 * p["tempo_gain"] * (tempo - 0.5) * max(0.0, 1 + fit * At[a][1]))
            shots_open = rng.binomial(g2, _sig(x3))
            qual = (p["q"] * (0.5 * (CR - BX + h) + 0.5 * (FN - GK + h)) - p["width_q"] * (width - 0.5)
                    + 0.18 * exposure - 0.15 * sc + 0.4 * p["dir_gain"] * (dirn - 0.5) * max(0.0, 1 + fit * At[a][4]))
            pg = np.clip(p["xg"] * np.exp(qual), 0.01, 0.6)
            g_open = rng.binomial(shots_open, pg)

            sp_n = rng.poisson(p["sp_n"] * (1 + 0.25 * (width - 0.5)))
            sp_shots = rng.binomial(sp_n, _sig(np.log(p["sp_p"] / (1 - p["sp_p"])) + p["k"] * (SP - SD + h)))
            g_sp = rng.binomial(sp_shots, np.clip(p["sp_xg"] * np.exp(p["q"] * (SP - SD)), 0.01, 0.4))

            goals[a] += g_open + g_sp
            stats["seq"][a] += seq
            stats["shots"][a] += shots_open + sp_shots
            stats["xg"][a] += shots_open * pg + sp_shots * p["sp_xg"]
            if m0 >= 70:
                stats["late_xg_against"][d] += shots_open * pg + sp_shots * p["sp_xg"]

            # turnovers team a gave away -> transitions for team d
            hi_share = np.clip(p["hi_to"] + p["hi_to_press"] * (eng_d - 0.5), 0.05, 0.95)
            hi_to = rng.binomial(fail1, hi_share)
            mid_to = rng.binomial(fail2 + (g2 - shots_open),
                                  np.clip(p["mid_counter"] * (1 + 2 * (A0[d][4] - D0[a][4])), 0.01, 0.6))
            regain = np.clip(p["cp_regain"] * cp_a * max(0.0, 1 + fit * Dt[a][0]) * np.maximum(0.0, 1 - 2 * ca)
                             - p["fatigue"] * load[a] * late * relief * 0.5, 0, 0.9)
            killed_hi = rng.binomial(hi_to, regain)
            killed_mid = rng.binomial(mid_to, regain * 0.7)
            trans = (hi_to - killed_hi) + (mid_to - killed_mid)
            BUd, PGd, CRd, FNd, TRd, SPd = A0[d] - bench[d]
            RD_a = D0[a][4] - bench[a] - fat_a
            xt = (p["bT"] + p["k"] * (TRd - RD_a - h) + p["cp_risk"] * (cp_a - 0.5)
                  + p["line_counter"] * np.maximum(0.0, line_a - 0.5) + p["commit_risk"] * np.maximum(0.0, commit[a])
                  + 0.5 * inst[a])
            t_shots = rng.binomial(trans, _sig(xt))
            qd = p["q"] * (0.5 * (CRd - D0[a][2] - h) + 0.5 * (FNd - D0[a][3] - h))
            pgt = np.clip(p["xg"] * p["xg_trans"] * np.exp(qd), 0.01, 0.6)
            g_t = rng.binomial(t_shots, pgt)
            goals[d] += g_t
            stats["shots"][d] += t_shots
            stats["trans_shots"][d] += t_shots
            stats["xg"][d] += t_shots * pgt
            stats["hi_to_won"][d] += hi_to
            if m0 >= 70:
                stats["late_xg_against"][a] += t_shots * pgt
            regained = killed_hi + killed_mid
            s2b = rng.binomial(rng.binomial(regained, _sig(x2 + 0.3)), _sig(x3))
            goals[a] += rng.binomial(s2b, pg)
            stats["shots"][a] += s2b
            stats["xg"][a] += s2b * pg
    return (goals, stats) if detail else goals


def points(gh, ga):
    return np.where(gh > ga, 3, np.where(gh == ga, 1, 0)), np.where(ga > gh, 3, np.where(gh == ga, 1, 0))


def simulate_season(teams, n, rng, p=P):
    """n parallel seasons for a list of 20 Teams. Returns points (n, 20) and goal totals."""
    m = len(teams)
    pts = np.zeros((n, m)); gf = np.zeros((n, m)); ga = np.zeros((n, m))
    for i in range(m):
        for j in range(m):
            if i == j:
                continue
            g = simulate_match(teams[i], teams[j], n, rng, p)
            ph, pa = points(g[0], g[1])
            pts[:, i] += ph; pts[:, j] += pa
            gf[:, i] += g[0]; ga[:, i] += g[1]; gf[:, j] += g[1]; ga[:, j] += g[0]
    return pts, gf, ga
