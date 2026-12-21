'use client';

import type { BallEvent } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';
import type { InningsSummaryItem } from '@/lib/api';

interface BallFeedProps {
  balls: BallEvent[];
  summaries: InningsSummaryItem[];
  loading: boolean;
  error: string | null;
  selectedSeq: number | null;
}

export function BallFeed({ balls, summaries, loading, error, selectedSeq }: BallFeedProps) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  const overRunsMap = new Map<string, number>();
  for (const b of balls) {
    const k = `${b.matchCycle}-${b.innings}-${b.over}`;
    overRunsMap.set(k, (overRunsMap.get(k) ?? 0) + b.totalRuns);
  }

  return (
    <section className="sculpted-card" aria-label="Live commentary timeline">
      <div className="card-head">
        <h2 className="card-title">Live commentary</h2>
        <span className="meta-text mono">{ordered.length} balls</span>
      </div>

      {summaries.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {summaries.slice(0, 2).map((sum) => (
            <div key={sum.id} className="summary-band">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <strong style={{ fontSize: 13 }}>Innings {sum.innings} highlights</strong>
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="skeleton" style={{ width: '90%' }} />
          <div className="skeleton" style={{ width: '74%' }} />
          <div className="skeleton" style={{ width: '82%' }} />
        </div>
      ) : error && ordered.length === 0 ? (
        <div className="banner banner--err">
          <span>{error}</span>
        </div>
      ) : ordered.length === 0 ? (
        <p className="meta-text" style={{ margin: 0 }}>
          No deliveries yet. Live ball updates will stream in under half a second.
        </p>
      ) : (
        <ul className="timeline-list feed-scroll">
          {ordered.map((ball, idx) => {
            const token = toRibbonBall(ball);
            const prev = ordered[idx - 1];
            const showOverDivider =
              ball.isLegal &&
              ball.ballInOver === 6 &&
              (!prev || prev.over !== ball.over || prev.innings !== ball.innings);
            const overTotal = overRunsMap.get(`${ball.matchCycle}-${ball.innings}-${ball.over}`) ?? 0;

            const rowTone =
              token.outcome === 'wicket'
                ? ' timeline-row--wicket'
                : token.outcome === 'six'
                  ? ' timeline-row--six'
                  : token.outcome === 'four'
                    ? ' timeline-row--four'
                    : '';
            const selectedCls = selectedSeq === ball.seq ? ' timeline-row--selected' : '';

            return (
              <li key={ball.seq} id={`ball-seq-${ball.seq}`}>
                {showOverDivider ? (
                  <div className="over-band">
                    <span>End of over {ball.over} · Innings {ball.innings}</span>
                    <span className="mono">{overTotal} runs</span>
                  </div>
                ) : null}
                <div className={`timeline-row${rowTone}${selectedCls}`}>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      width: 40,
                      flexShrink: 0,
                    }}
                  >
                    <span className={`feed-orb feed-orb--${token.outcome}`}>{token.label}</span>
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
                    <p
                      style={{
                        margin: '3px 0 0 0',
                        fontSize: 14,
                        color: 'var(--color-ink-2)',
                        lineHeight: 1.5,
                      }}
                    >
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
