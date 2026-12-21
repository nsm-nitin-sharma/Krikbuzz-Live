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

  return (
    <section className="surface surface-pad" aria-label="Ball by ball commentary">
      <div className="section-header">
        <h2 className="section-title">Ball by ball</h2>
        <span className="meta-text mono">{ordered.length} deliveries</span>
      </div>

      {/* G2: Innings Summaries (3 grounded highlights) */}
      {summaries.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
          {summaries.slice(0, 2).map((sum) => (
            <div
              key={sum.id}
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-control)',
                backgroundColor: 'var(--color-accent-tint)',
                border: '1px solid var(--color-rule)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-ink)' }}>
                  Innings {sum.innings} summary
                </span>
                <span className="meta-text mono">{sum.source}</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--color-ink-2)' }}>
                {sum.highlights.map((h, i) => (
                  <li key={i} style={{ marginBottom: 2 }}>
                    {h}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}

      {loading && ordered.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16 }}>
          <div className="skeleton" style={{ width: '90%' }} />
          <div className="skeleton" style={{ width: '75%' }} />
          <div className="skeleton" style={{ width: '82%' }} />
        </div>
      ) : error && ordered.length === 0 ? (
        <div className="banner banner--err" style={{ marginTop: 16 }}>
          <span>{error}</span>
        </div>
      ) : ordered.length === 0 ? (
        <p className="meta-text" style={{ margin: '16px 0 0 0' }}>
          No deliveries bowled yet. Live ball updates will appear here in under a second.
        </p>
      ) : (
        <ul className="row-list scroll-pane" style={{ marginTop: 4 }}>
          {ordered.map((ball, idx) => {
            const token = toRibbonBall(ball);
            return (
              <li
                key={ball.seq}
                className={`row-item${idx === 0 ? ' row-item--flash' : ''}`}
              >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 46, flexShrink: 0 }}>
                  <span className={`ribbon-ball ribbon-ball--${token.outcome}`}>{token.label}</span>
                  <span className="meta-text mono" style={{ marginTop: 4 }}>
                    {ball.over - 1}.{ball.ballInOver}
                  </span>
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-ink)' }}>
                      {ball.bowler} to {ball.striker}
                    </span>
                    <span className="meta-text mono">
                      #{ball.seq}
                      {ball.commentarySource !== 'deterministic' ? ` · ${ball.commentarySource}` : ''}
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0 0', fontSize: 13, color: 'var(--color-ink-2)' }}>
                    {ball.commentary ?? `${ball.totalRuns} run(s) recorded.`}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
