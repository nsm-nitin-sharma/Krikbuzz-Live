'use client';

import { useState } from 'react';
import type { BallEvent, MatchSummary } from '@krikbuzz/shared';
import { MomentumWorm } from './MomentumWorm';

interface ScorecardPanelProps {
  match: MatchSummary | null;
  balls: BallEvent[];
  onSelectBall?: (seq: number) => void;
}

export function ScorecardPanel({ match, balls, onSelectBall }: ScorecardPanelProps) {
  const [chartMode, setChartMode] = useState<'worm' | 'manhattan'>('worm');

  if (!match) return null;
  const sc = match.scorecard;
  const maxOverRuns = Math.max(12, ...sc.oversSummary.map((o) => o.runs));
  const maxBatterRuns = Math.max(1, ...sc.batters.map((b) => b.runs));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Momentum Worm / Manhattan Card */}
      <section className="sculpted-card" aria-label="Match momentum chart">
        <div className="card-head">
          <h2 className="card-title">Momentum · {sc.battingTeam}</h2>
          <div style={{ display: 'inline-flex', gap: 6 }}>
            <button
              type="button"
              className={`mini-toggle${chartMode === 'worm' ? ' mini-toggle--active' : ''}`}
              onClick={() => setChartMode('worm')}
            >
              Worm
            </button>
            <button
              type="button"
              className={`mini-toggle${chartMode === 'manhattan' ? ' mini-toggle--active' : ''}`}
              onClick={() => setChartMode('manhattan')}
            >
              Overs
            </button>
          </div>
        </div>

        {chartMode === 'worm' ? (
          <MomentumWorm match={match} balls={balls} onSelectBall={onSelectBall} />
        ) : sc.oversSummary.length > 0 ? (
          <svg
            viewBox="0 0 380 132"
            width="100%"
            height="132"
            role="img"
            aria-label="Runs scored in each over"
            style={{ display: 'block' }}
          >
            {[0, 0.5, 1].map((frac) => {
              const y = 104 - frac * 78;
              return (
                <g key={frac}>
                  <line x1="28" y1={y} x2="368" y2={y} stroke="var(--color-rule-strong)" strokeWidth="1" />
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
              const totalSlots = Math.max(match.oversPerInnings, sc.oversSummary.length);
              const slotW = Math.min(62, 320 / totalSlots);
              const barW = Math.min(28, slotW - 14);
              const x = 44 + i * slotW;
              const barH = Math.max(3, (ov.runs / maxOverRuns) * 78);
              const y = 104 - barH;
              return (
                <g key={ov.over}>
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx="3"
                    fill={ov.wickets > 0 ? 'var(--color-wicket)' : 'var(--color-accent)'}
                  />
                  <text
                    x={x + barW / 2}
                    y={y - 5}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontWeight="600"
                    fill="var(--color-ink)"
                    fontFamily="var(--font-mono)"
                  >
                    {ov.runs}
                  </text>
                  <text
                    x={x + barW / 2}
                    y="122"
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
        ) : (
          <p className="meta-text" style={{ margin: 0 }}>Over breakdown appears after delivery 1.</p>
        )}
      </section>

      {/* Full Batting & Bowling Studio Grid */}
      <div className="studio-grid">
        <section className="sculpted-card" aria-label="Batting scorecard">
          <div className="card-head">
            <h2 className="card-title">Batting</h2>
            <span className="meta-text mono">
              {sc.runs}/{sc.wickets} ({sc.overs})
            </span>
          </div>

          {sc.batters.length === 0 ? (
            <p className="meta-text" style={{ margin: 0 }}>
              Batting figures appear after the first ball.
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
                        <div style={{ fontWeight: b.isOut ? 400 : 600 }}>
                          {b.name}{b.isOut ? '' : '*'}
                        </div>
                        <div className="meta-text" style={{ fontSize: 11 }}>
                          {b.dismissal ?? 'not out'}
                        </div>
                        <div className="share-bar" aria-hidden="true">
                          <div
                            className="share-fill"
                            style={{ transform: `scaleX(${b.runs / maxBatterRuns})` }}
                          />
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
        </section>

        <section className="sculpted-card" aria-label="Bowling scorecard">
          <div className="card-head">
            <h2 className="card-title">Bowling</h2>
            <span className="meta-text mono">Extras {sc.extras.total}</span>
          </div>

          {sc.bowlers.length === 0 ? (
            <p className="meta-text" style={{ margin: 0 }}>
              Bowling figures appear after the first ball.
            </p>
          ) : (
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
                      <td style={{ fontWeight: 500 }}>{bw.name}</td>
                      <td className="num">{bw.overs}</td>
                      <td className="num">{bw.runsConceded}</td>
                      <td className="num" style={{ fontWeight: 600 }}>{bw.wickets}</td>
                      <td className="num">{bw.economy.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {sc.fallOfWickets.length > 0 ? (
            <div style={{ paddingTop: 12, borderTop: '1px solid var(--color-rule)' }}>
              <div className="meta-text" style={{ marginBottom: 4, fontWeight: 500 }}>
                Fall of wickets
              </div>
              <p className="meta-text mono" style={{ margin: 0, lineHeight: 1.75 }}>
                {sc.fallOfWickets
                  .map((f) => `${f.wicketNumber}-${f.score} (${f.batter}, ${f.overs})`)
                  .join('   ')}
              </p>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
