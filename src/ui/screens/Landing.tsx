import { getShape } from '../../engine/shapes';

/**
 * The front door: says plainly what this is and who it is for, then gets out of the way.
 * The pitch is real data: the 4-4-2 out-of-possession preset and the 3-2-5 in possession, slot by slot.
 */
export function Landing({ onStart, resume }: { onStart: () => void; resume?: { label: string; go: () => void } }) {
  return (
    <div className="landing">
      <header className="lp-top">
        <span className="lp-mark">Tactic Simulator</span>
        <span className="grow" />
        {resume && <button type="button" className="btn ghost small lp-resume" onClick={resume.go}>{resume.label}</button>}
        <button type="button" className="btn small" onClick={onStart}>Start</button>
      </header>

      <main className="lp-main">
        <section className="lp-hero">
          <div className="lp-copy">
            <h1>Test a tactical idea in minutes.</h1>
            <p className="lp-lede">
              Tactic Simulator is a quick, realistic football tactics sandbox. Pick a shape in and out of possession, put every player
              exactly where you want him, set the instructions, then play out a 38-game season and see whether the idea holds up.
            </p>
            <p className="lp-lede">
              It is built for tactics nerds, and especially for Football Manager players who want to try something without spending a save on it.
            </p>
            <div className="lp-cta">
              <button type="button" className="btn primary" onClick={onStart} data-testid="landing-start">Start a career</button>
              {resume && <button type="button" className="btn" onClick={resume.go} data-testid="landing-resume">{resume.label}</button>}
            </div>
            <p className="small muted">Free, in your browser, no account. Saves stay on this device.</p>
          </div>
          <ShapeFigure />
        </section>

        <section className="lp-section" aria-labelledby="lp-how">
          <h2 id="lp-how">How it works</h2>
          <ol className="lp-steps">
            <li>
              <span className="lp-num">1</span>
              <h3>Get a squad</h3>
              <p>A random club with a board target that fits it. Share the seed and a friend gets the same league and players.</p>
            </li>
            <li>
              <span className="lp-num">2</span>
              <h3>Build the idea</h3>
              <p>Two shapes, every player's spot, roles, pressing, build-up, set pieces and late-game settings. A live readout rates twelve phases of play against the league as you go.</p>
            </li>
            <li>
              <span className="lp-num">3</span>
              <h3>Play it out</h3>
              <p>Simulate to January, adjust if you need to (new ideas cost familiarity), finish the season and see where the points came from.</p>
            </li>
          </ol>
        </section>

        <section className="lp-section" aria-labelledby="lp-model">
          <h2 id="lp-model">What it accounts for</h2>
          <ul className="lp-facts">
            <li><b>Twelve phases of play.</b> From build-up and chance creation to rest defence and set-piece defence, each rated against the league.</li>
            <li><b>Fit and familiarity.</b> How well each player suits his role and position, and how well the squad knows the tactic.</li>
            <li><b>Trade-offs.</b> A high line or a hard press costs something, and the readout says what.</li>
            <li><b>A long season.</b> Fatigue, physical load, injuries and rotation over 38 games.</li>
            <li><b>Real numbers.</b> Results are checked against real league data, so points totals and scorelines land in realistic ranges.</li>
            <li><b>A fair board.</b> You are judged against what your squad should achieve, not against the title.</li>
          </ul>
        </section>
      </main>

      <footer className="lp-foot small muted">Not affiliated with Football Manager or Sports Interactive.</footer>
    </div>
  );
}

const W = 300, H = 400;
const at = (p: { x: number; y: number }) => ({ x: 4 + (p.x / 100) * (W - 8), y: H - 4 - (p.y / 100) * (H - 8) });

function ShapeFigure() {
  const oop = getShape('4-4-2', 'oop'), ip = getShape('3-2-5', 'ip');
  return (
    <figure className="lp-figure">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="One eleven, two shapes: a 4-4-2 out of possession becoming a 3-2-5 in possession">
        <rect x="4" y="4" width={W - 8} height={H - 8} fill="var(--pitch)" stroke="var(--pitch-line)" strokeWidth="1.5" />
        <line x1="4" y1={H / 2} x2={W - 4} y2={H / 2} stroke="var(--pitch-line)" />
        <circle cx={W / 2} cy={H / 2} r="38" fill="none" stroke="var(--pitch-line)" />
        <rect x={W / 2 - 70} y={H - 64} width="140" height="60" fill="none" stroke="var(--pitch-line)" />
        <rect x={W / 2 - 70} y="4" width="140" height="60" fill="none" stroke="var(--pitch-line)" />
        {oop.slots.map((s, i) => {
          const a = at(s), b = at(ip.slots[i]);
          return <line key={`l${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--line-strong)" strokeDasharray="3 3" />;
        })}
        {oop.slots.map((s, i) => { const a = at(s); return <circle key={`o${i}`} cx={a.x} cy={a.y} r="7" fill="var(--panel)" stroke="var(--ink-3)" strokeWidth="1.5" />; })}
        {ip.slots.map((s, i) => { const b = at(s); return <circle key={`i${i}`} cx={b.x} cy={b.y} r="7" fill="var(--accent)" />; })}
      </svg>
      <figcaption className="small ink2">
        <span className="lp-key"><span className="lp-dot hollow" /> Out of possession: 4-4-2</span>
        <span className="lp-key"><span className="lp-dot" /> In possession: 3-2-5</span>
      </figcaption>
    </figure>
  );
}
