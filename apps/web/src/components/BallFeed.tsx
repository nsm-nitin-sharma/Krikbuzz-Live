'use client';

import type { BallEvent } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';
import type { InningsSummaryItem } from '@/lib/api';

interface BallFeedProps {
  balls: BallEvent[];
  summaries: InningsSummaryItem[];
  loading: boolean;
  error: string | null;
}

export function BallFeed({ balls, summaries, loading, error }: BallFeedProps) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  // Compute over run totals for inline over-break dividers
  const overRunsMap = new Map<string, number>();
  for (const b of balls) {
    const k = `${b.matchCycle}-${b.innings}-${b.over}`;
    overRunsMap.set(k, (overRunsMap.get(k) ?? 0) + b.totalRuns);
  }

  return (
    <section className="ledger-section" aria-label="Ball by ball commentary">
      <div className="ledger-head">
        <h2 className="ledger-title">Ball by ball</h2>
        <span className="meta-text mono">{ordered.length} deliveries</span>
      </div>

      {/* G2: Innings Summaries */}
      {summaries.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {summaries.slice(0, 2).map((sum) => (
            <div key={sum.id} className="summary-strip">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 17,
                    fontWeight: 700,
                    color: 'var(--color-ink)',
                  }}
                >
                  Innings {sum.innings} highlights
                </span>
                <span className="meta-text mono">{sum.source}</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--color-ink-2)' }}>
                {sum.highlights.map((h, i) => (
                  <li key={i} style={{ marginBottom: 3 }}>
                    {h}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}

      {loading && ordered.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 8 }}>
          <div className="skeleton" style={{ width: '92%' }} />
          <div className="skeleton" style={{ width: '78%' }} />
          <div className="skeleton" style={{ width: '85%' }} />
        </div>
      ) : error && ordered.length === 0 ? (
        <div className="banner banner--err">
          <span>{error}</span>
        </div>
      ) : ordered.length === 0 ? (
        <p className="meta-text" style={{ margin: '8px 0 0 0' }}>
          Waiting for the first delivery. Updates stream in under half a second.
        </p>
      ) : (
        <ul className="row-list scroll-pane">
          {ordered.map((ball, idx) => {
            const token = toRibbonBall(ball);
            const prev = ordered[idx - 1];
            const showOverDivider =
              ball.isLegal &&
              ball.ballInOver === 6 &&
              (!prev || prev.over !== ball.over || prev.innings !== ball.innings);
            const overKey = `${ball.matchCycle}-${ball.innings}-${ball.over}`;
            const overTotal = overRunsMap.get(overKey) ?? 0;

            return (
              <li key={ball.seq}>
                {showOverDivider ? (
                  <div className="over-divider">
                    <span>End of over {ball.over} · Innings {ball.innings}</span>
                    <span>{overTotal} runs</span>
                  </div>
                ) : null}
                <div className={`row-item${idx === 0 ? ' row-item--flash' : ''}`}>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      width: 44,
                      flexShrink: 0,
                    }}
                  >
                    <span className={`feed-disc feed-disc--${token.outcome}`}>{token.label}</span>
                    <span className="meta-text mono" style={{ marginTop: 4, fontSize: 11 }}>
                      {ball.over - 1}.{ball.ballInOver}
                    </span>
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        alignItems: 'baseline',
                      }}
                    >
                      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-ink)' }}>
                        {ball.bowler} to {ball.striker}
                      </span>
                      <span className="meta-text mono" style={{ fontSize: 11 }}>
                        #{ball.seq}
                        {ball.commentarySource !== 'deterministic' ? ` · ${ball.commentarySource}` : ''}
                      </span>
                    </div>
                    <p style={{ margin: '3px 0 0 0', fontSize: 14, color: 'var(--color-ink-2)', lineHeight: 1.45 }}>
                      {ball.commentary ?? `${ball.totalRuns} run(s) recorded.`}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
