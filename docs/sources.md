# Sources

What each source supports in these docs. Accessed 24 November 2026.

## Data

- **Premier League match results 2000-01 to 2025-26** (goals, results, shots, shots on target), football-data.co.uk data as mirrored by the `datasets/football-datasets` GitHub repository: https://github.com/datasets/football-datasets. Everything labelled [Data] is computed from this by `research/calibrate.py`.

## Football Manager reference

- Sports Interactive, "In Possession, Out of Possession: FM26's New Tactical Evolution": https://www.footballmanager.com/fm26/features/possession-out-possession-fm26s-new-tactical-evolution (dual formations, four tactic views, OOP roles).
- FM Scout, "FM26 Team Instructions Guide": https://www.fmscout.com/a-fm26-team-instructions-guide.html (full instruction list by phase, options, pairing rules, trade-offs).
- Operation Sports, "FM26 introduces new tactics system": https://www.operationsports.com/football-manager-26-introduces-new-tactics-system (roles removed, star ratings).
- All Things How, "How tactics work in FM27": https://allthings.how/?p=360427 (10 tactical styles, mentality scale, instruction lists).
- Sports Interactive, FM27 Tactical Effectiveness feature page: https://www.footballmanager.com/de/node/1149 (tactical understanding, player ability, acceptance).
- Sports Interactive blog on mid-season tactical overhauls: https://www.footballmanager.com/node/602 (radical changes cause a big familiarity loss).
- SI community forum on familiarity components: https://community.sports-interactive.com/forums/topic/324191-approach-to-management (changing a component lowers that component's familiarity).

## Squad stability, chemistry, familiarity

- "Does Stability Foster Team Performance? A European Football (Soccer) Inquiry" (PDF): https://www.professormarkvanvugt.com/images/files/DoesStabilityFosterTeamPerformance.pdf (Premier League 1998-99 to 2006-07; stability predicts points with past performance controlled, beta 0.14; stronger for goals scored than conceded).
- "How Team Familiarity Mitigates Negative Consequences of Team Composition Disruptions: An Analysis of Premier League Teams" (2023): https://pmc.ncbi.nlm.nih.gov/articles/PMC11999323 (familiarity measured as minutes-weighted months played together).
- CIES Football Observatory Weekly Post 268: https://football-observatory.com/IMG/sites/b5wp/2019/wp268/en/ (Premier League new signings played 15.7% of minutes early in 2019-20).
- CIES Football Observatory Weekly Post 165: https://football-observatory.com/Squad-stability-the-European-league-rankings-1708 (36% to 45% of big-5 squads joined within a year).

## Transfers

- Sky Sports, January 2024 window: https://www.skysports.com/news/11095/13040953/premier-league-transfers-dramatic-fall-in-spending-in-january-2024-window (£96.2m on 12 permanent signings with disclosed fees).
- ESPN on Deloitte figures for January 2024: https://global.espn.com/football/story/_/id/39442232/prem-clubs-transfer-spend-715m-2023-total-report (about £100m vs the £815m January 2023 record).
- Sky Sports, January 2024 analysis: https://www.skysports.com/football/news/12040/13061697/january-transfer-window-premier-league-clubs-cut-back-after-record-summer-amid-profitability-and-sustainability-rules-crackdown (record £2.44bn summer 2023).
- Sky Sports, summer 2024 window: https://www.skysports.com/football/news/11661/13204114/premier-league-transfers-chelsea-man-utd-brighton-and-tottenham-top-spending-chart (118 permanent signings with disclosed fees).
- Premier League, January 2023 window review: https://premierleague.com:443/news/3043615 (64 senior signings).
- ESPN, January window analysis: https://global.espn.com/football/story/_/id/47811021/premier-league-desperation-rankings-all-20-teams-transfer-window-panic (January signings about 20% dearer than comparable summer signings).

## Academy

- BritBrief, reporting official Premier League figures obtained by the i newspaper: https://britbrief.co.uk/sports/football/97-of-premier-league-academy-players-released-before-18.html (97% of former elite academy players aged 21 to 26 never played a Premier League minute).
- Premier League, EPPP key facts: https://premierleague.com/news/2911916 (566 homegrown Premier League debutants since the EPPP launched).

## Ageing

- Linköping University, soccer ageing curves (PDF): https://www.ida.liu.se/~nikca89/papers/isace24.pdf (overall peak 25 to 27 by position).
- Dendir (2016), peak age in professional soccer, Journal of Sports Analytics: https://journals.sagepub.com/doi/full/10.3233/JSA-160021.
- Study of UEFA Champions League players' ages (2019), Frontiers in Psychology: https://pmc.ncbi.nlm.nih.gov/articles/PMC6360147 (goalkeepers and centre-backs peak later, to about 31).
- "The Aging Curve: How Age Affects Physical Performance in Elite Football": https://pmc.ncbi.nlm.nih.gov/articles/PMC12551122 (physical peaks 24.8 to 26).

## Squad rules, fitness and injuries

- ESPN, Premier League reintroduces five substitutes from 2022-23: https://global.espn.com/football/story/_/id/37626928/premier-league-clubs-reintroduce-five-substitutes-rule-next-season (five substitutions in three in-game windows plus half-time, nine named substitutes).
- Manchester United, Premier League substitutes rule change: https://www.manutd.com/en/news/detail/premier-league-to-reintroduce-five-substitutes-for-2022-23-season (same rule, nine on the teamsheet).
- Ekstrand, Hägglund and Waldén, "Injury incidence and injury patterns in professional football: the UEFA injury study", BJSM: https://bjsm.bmj.com/content/45/7/553.long (8.0 injuries per 1000 h overall; 27.5 in matches vs 4.1 in training; mean 254 h exposure a season; about 25 players per team).
- Dupont et al. (2010), "Effect of 2 soccer matches in a week on physical performance and injury rate", Am J Sports Med: https://pubmed.ncbi.nlm.nih.gov/20400751/ (physical performance held up; injury rate 25.6 vs 4.1 per 1000 h).
- Howle, Waterson and Duffield (2020), "Injury incidence and workloads during congested schedules in football", Int J Sports Med: https://opus.lib.uts.edu.au/bitstream/10453/138269/1/Howle%20et%20al%202020%20IJSM.pdf (cites a 21% higher injury rate when fewer than 3 days separate matches, vs more than 6, in over 45,000 observations).

## Claude Code (for the build)

- Model configuration and effort levels: https://code.claude.com/docs/en/model-config.md (levels low, medium, high, xhigh, max; `--effort` flag; max can overthink).
- Keep Claude working toward a goal: https://code.claude.com/docs/en/goal.md (`/goal` condition, evaluator after every turn, resume with `--continue`).
- Best practices: https://code.claude.com/docs/en/best-practices.md (keep CLAUDE.md short, give Claude a check it can run, adversarial review subagent, auto mode).

## Expectations and managers

- University of Salford, wage bill and league finish (2017): https://news-archive.salford.ac.uk/news/articles/2017/wage-bill-is-best-indicator-of-premier-league-finish.html ("three mini-leagues").
- De Economist (Springer), managerial change in the Premier League: https://link.springer.com/article/10.1007/s10645-016-9277-0 (replacement probability rises when performance falls short of bookmaker-based expectations).
