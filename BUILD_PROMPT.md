# One-shot build: how to launch

## Settings

- **Model:** Opus.
- **Effort:** `xhigh`. This is a large build with many interacting systems and strict tests, so the extra reasoning depth is worth the cost. `max` is documented as prone to overthinking. `high` would also work, but expect more fix-up loops.
- **Permission mode:** auto, so the run doesn't stop for approvals.
- **Driver:** `/goal`. A separate evaluator checks the condition after every turn and keeps Claude working until it's met, so the build doesn't stop at "looks done".

## Steps (terminal)

1. Open a terminal in this repo folder (`Tactic Sim Repository`).
2. Run:
   ```
   claude --model opus --effort xhigh --permission-mode auto
   ```
3. Paste the goal below as a single message.
4. Leave it running. It will take a long time.
   - If it pauses on a usage limit, it resumes when the limit resets.
   - If you close the terminal, `claude --continue` picks the session back up with the goal still active.
   - `/goal` with no arguments shows progress.

In the Claude desktop app instead: open this folder in a Code session, pick Opus, run `/effort xhigh`, switch the permission mode to auto, then paste the goal.

## The goal (paste this)

```
/goal Build the complete Tactic Simulator in this repo exactly as specified in CLAUDE.md, docs/01 to docs/08 and research/, following the phase order and gates in docs/08-architecture-and-build.md section 4, and show each gate's command output before starting the next phase. The goal is met only when all of the following are shown in this conversation: (1) every box in BUILD_CHECKLIST.md is ticked, each with evidence (command output or a screenshot path); (2) npm run verify exits 0, covering typecheck, lint, unit tests, the research/out/parity_fixtures.json parity test, league calibration, slider balance, exploit search, situational, January, rotation, progression, determinism and squad-rules tests, and a Playwright run that plays two full seasons through the UI including a January change and a summer board pick; (3) npm run build exits 0; (4) screenshots of every screen in docs/07-ui-ux.md section 3 were taken from the running app and checked against that section, with any mismatch fixed; (5) a fresh-context subagent reviewed the finished build against docs/08-architecture-and-build.md section 6 and every gap it found that affects correctness or a stated requirement is fixed. Constraints: never change a tuned constant or a test tolerance just to make a test pass, and log any justified change with before and after numbers in docs/DEVIATIONS.md; do not stop to ask questions, decide from the docs and log the choice in docs/DEVIATIONS.md; no placeholder or demo data anywhere in the UI; no em dashes in user-facing copy; commit to git at the end of each phase with a clear message, and do not push.
```

## After it finishes

- `npm run dev` and play a season.
- Read `docs/DEVIATIONS.md` for every call it made on its own.
- Push when you're happy: `git push`.
