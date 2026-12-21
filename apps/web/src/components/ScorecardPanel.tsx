'use client';

import type { MatchSummary } from '@krikbuzz/shared';

interface ScorecardPanelProps {
  match: MatchSummary | null;
}

/**
 * Full Batting & Bowling ledger + Fall of Wickets + single inline SVG Runs-per-Over (Manhattan) chart.
 * Strictly follows Hallmark data-viz.md: baseline zero, single accent series, hairline gridlines, zero shadows.
 */
export function ScorecardPanel({ match }: ScorecardPanelProps) {
  if (!match) return null;
  const sc = match.scorecard;
  const maxOverRuns = Math.max(12, ...sc.oversSummary.map((o) => o.runs));

  return (
    <section className="surface surface-pad" aria-label="Match scorecard and runs per over">
      <div className="section-header">
        <h2 className="section-title">
          Scorecard · {sc.battingTeam}
        </h2>
        <span className="meta-text mono">
          {sc.runs}/{sc.wickets} ({sc.overs})
        </span>
      </div>

      {/* Inline SVG Manhattan Chart (Runs per Over) */}
      {sc.oversSummary.length > 0 ? (
        <div style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span className="meta-text">Runs per over</span>
            <span className="meta-text mono">Baseline 0</span>
          </div>
          <svg
            viewBox={`0 0 360 120`}
            width="100%"
            height="120"
            role="img"
            aria-label="Runs scored in each over"
            style={{ display: 'block' }}
          >
            {[0, 0.5, 1].map((frac) => {
              const y = 96 - frac * 76;
              return (
                <g key={frac}>
                  <line x1="28" y1={y} x2="352" y2={y} stroke="var(--color-rule-strong)" strokeWidth="1" />
                  <text
                    x="22"
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="var(--color-muted)"
                    fontFamily="var(--font-mono)"
                  >
                    {Math.round(frac * maxOverRuns)}
                  </text>
                </g>
              );
            })}
            {sc.oversSummary.map((ov, i) => {
              const slotW = Math.min(54, 300 / Math.max(match.oversPerInnings, sc.oversSummary.length));
              const x = 44 + i * slotW;
              const barH = Math.max(2, (ov.runs / maxOverRuns) * 76);
              const y = 96 - barH;
              return (
                <g key={ov.over}>
                  <rect
                    x={x}
                    y={y}
                    width={Math.min(24, slotW - 10)}
                    height={barH}
                    rx="2"
                    fill={ov.wickets > 0 ? 'var(--color-wicket)' : 'var(--color-accent)'}
                  />
                  <text
                    x={x + Math.min(24, slotW - 10) / 2}
                    y={y - 4}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--color-ink)"
                    fontFamily="var(--font-mono)"
                  >
                    {ov.runs}
                  </text>
                  <text
                    x={x + Math.min(24, slotW - 10) / 2}
                    y="112"
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--color-muted)"
                    fontFamily="var(--font-mono)"
                  >
                    Ov {ov.over}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : null}

      {/* Batting Table */}
      <div style={{ marginTop: 16 }}>
        <h3 className="meta-text" style={{ margin: '0 0 8px 0', fontWeight: 500 }}>
          Batting
        </h3>
        {sc.batters.length === 0 ? (
          <p className="meta-text" style={{ margin: 0 }}>
            Batting figures will appear once the first ball is bowled.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Batter</th>
                  <th className="num">R</th>
                  <th className="num">B</th>
                  <th className="num">4s</th>
                  <th className="num">6s</th>
                  <th className="num">SR</th>
                </tr>
              </thead>
              <tbody>
                {sc.batters.map((b) => (
                  <tr key={b.name}>
                    <td>
                      <div style={{ fontWeight: b.isOut ? 400 : 500 }}>{b.name}{b.isOut ? '' : '*'}</div>
                      <div className="meta-text" style={{ fontSize: 11 }}>
                        {b.dismissal ?? 'not out'}
                      </div>
                    </td>
                    <td className="num" style={{ fontWeight: 600 }}>{b.runs}</td>
                    <td className="num">{b.balls}</td>
                    <td className="num">{b.fours}</td>
                    <td className="num">{b.sixes}</td>
                    <td className="num">{b.strikeRate.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bowling Table */}
      {sc.bowlers.length > 0 ? (
        <div style={{ marginTop: 20 }}>
          <h3 className="meta-text" style={{ margin: '0 0 8px 0', fontWeight: 500 }}>
            Bowling
          </h3>
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Bowler</th>
                  <th className="num">O</th>
                  <th className="num">R</th>
                  <th className="num">W</th>
                  <th className="num">Eco</th>
                </tr>
              </thead>
              <tbody>
                {sc.bowlers.map((bw) => (
                  <tr key={bw.name}>
                    <td>{bw.name}</td>
                    <td className="num">{bw.overs}</td>
                    <td className="num">{bw.runsConceded}</td>
                    <td className="num" style={{ fontWeight: 600 }}>{bw.wickets}</td>
                    <td className="num">{bw.economy.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Fall of Wickets */}
      {sc.fallOfWickets.length > 0 ? (
        <div style={{ marginTop: 16 }}>
          <h3 className="meta-text" style={{ margin: '0 0 6px 0', fontWeight: 500 }}>
            Fall of wickets
          </h3>
          <p className="meta-text mono" style={{ margin: 0, lineHeight: 1.7 }}>
            {sc.fallOfWickets
              .map((f) => `${f.wicketNumber}-${f.score} (${f.batter}, ${f.overs})`)
              .join('  ')}
          </p>
        </div>
      ) : null}
    </section>
  );
}
