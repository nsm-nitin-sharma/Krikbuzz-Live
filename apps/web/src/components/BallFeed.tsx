'use client';

import { useState } from 'react';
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

type FeedFilter = 'all' | 'boundaries' | 'wickets' | 'extras';

/** Strips redundant leading "1.2 A. Singh to M. Marsh, " prefix for clean editorial prose. */
function cleanCommentary(ball: BallEvent): string {
  const raw = ball.commentary ?? `${ball.totalRuns} run(s) recorded.`;
  const stripped = raw
    .replace(/^\d+\.\d+\s+/, '')
    .replace(new RegExp(`^${ball.bowler.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+to\\s+${ball.striker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},\\s*`, 'i'), '')
    .replace(/^no ball from [^,.]+,?\s*/i, 'No ball. ');
  if (!stripped) return raw;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

export function BallFeed({ balls, summaries, loading, error, selectedSeq }: BallFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');

  const sortedAll = [...balls].sort((a, b) => b.seq - a.seq);
  const filtered = sortedAll.filter((b) => {
    if (filter === 'boundaries') return b.runsBatter >= 4;
    if (filter === 'wickets') return b.isWicket;
    if (filter === 'extras') return b.extraType !== 'none';
    return true;
  });

  // Group deliveries by over for rich mini-dot summary bands
  const overMap = new Map<string, { runs: number; wickets: number; dots: BallEvent[] }>();
  for (const b of balls) {
    const k = `${b.matchCycle}-${b.innings}-${b.over}`;
    const entry = overMap.get(k) ?? { runs: 0, wickets: 0, dots: [] };
    entry.runs += b.totalRuns;
    if (b.isWicket) entry.wickets += 1;
    entry.dots.push(b);
    overMap.set(k, entry);
  }
  for (const entry of overMap.values()) {
    entry.dots.sort((a, b) => a.seq - b.seq);
  }

  return (
    <section className="sculpted-card" aria-label="Live commentary timeline">
      <div className="feed-toolbar">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <h2 className="card-title">Live commentary</h2>
          <span className="meta-text mono">{filtered.length}</span>
        </div>

        <div className="feed-filters" role="group" aria-label="Filter commentary">
          {(
            [
              ['all', 'All'],
              ['boundaries', '4s & 6s'],
              ['wickets', 'Wickets'],
              ['extras', 'Extras'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`filter-chip${filter === key ? ' filter-chip--active' : ''}`}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* G2: Refined Innings Summary with numbered badges (no raw debug labels!) */}
      {summaries.length > 0 && filter === 'all' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {summaries.slice(0, 1).map((sum) => (
            <div key={sum.id} className="summary-band">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <strong style={{ fontSize: 13, color: 'var(--color-ink)' }}>
                  Innings {sum.innings} recap
                </strong>
                <span className="meta-text">
                  {sum.source === 'groq'
                    ? 'Groq summary'
                    : sum.source === 'gemini'
                      ? 'Gemini summary'
                      : 'Match highlights'}
                </span>
              </div>
              <ul className="summary-points">
                {sum.highlights.map((h, i) => (
                  <li key={i} className="summary-point">
                    <span className="summary-idx">{i + 1}</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}

      {loading && filtered.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="skeleton" style={{ width: '90%' }} />
          <div className="skeleton" style={{ width: '74%' }} />
          <div className="skeleton" style={{ width: '82%' }} />
        </div>
      ) : error && filtered.length === 0 ? (
        <div className="banner banner--err">
          <span>{error}</span>
        </div>
      ) : filtered.length === 0 ? (
        <p className="meta-text" style={{ margin: '12px 0' }}>
          {filter === 'all'
            ? 'Waiting for the first delivery. Updates stream live in under half a second.'
            : `No ${filter} recorded yet in this feed.`}
        </p>
      ) : (
        <div className="feed-scroll-wrap">
          <ul className="timeline-list feed-scroll">
            {filtered.map((ball, idx) => {
              const token = toRibbonBall(ball);
              const prev = filtered[idx - 1];
              const showOverHeader =
                filter === 'all' &&
                ball.isLegal &&
                ball.ballInOver === 6 &&
                (!prev || prev.over !== ball.over || prev.innings !== ball.innings);
              const overInfo = overMap.get(`${ball.matchCycle}-${ball.innings}-${ball.over}`);

              const rowTone =
                token.outcome === 'wicket'
                  ? ' timeline-row--wicket'
                  : token.outcome === 'six'
                    ? ' timeline-row--six'
                    : token.outcome === 'four'
                      ? ' timeline-row--four'
                      : '';
              const freshCls = idx === 0 && filter === 'all' ? ' timeline-row--fresh' : '';
              const selectedCls = selectedSeq === ball.seq ? ' timeline-row--selected' : '';

              return (
                <li key={ball.seq} id={`ball-seq-${ball.seq}`}>
                  {showOverHeader && overInfo ? (
                    <div className="feed-over-header">
                      <span style={{ fontWeight: 600 }}>
                        Over {ball.over} complete · {overInfo.runs} runs
                        {overInfo.wickets > 0 ? ` · ${overInfo.wickets} wkt` : ''}
                      </span>
                      <div className="over-mini-dots" aria-hidden="true">
                        {overInfo.dots.map((d) => {
                          const dt = toRibbonBall(d);
                          return (
                            <span
                              key={d.seq}
                              className={`over-mini-dot${
                                dt.outcome === 'four'
                                  ? ' over-mini-dot--four'
                                  : dt.outcome === 'six'
                                    ? ' over-mini-dot--six'
                                    : dt.outcome === 'wicket'
                                      ? ' over-mini-dot--wicket'
                                      : ''
                              }`}
                            >
                              {dt.label}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className={`timeline-row${rowTone}${freshCls}${selectedCls}`}>
                    <div className="feed-spine-col">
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
                          alignItems: 'center',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-ink)' }}>
                            {ball.bowler} → {ball.striker}
                          </span>
                          {token.outcome === 'six' ? (
                            <span className="feed-event-tag feed-event-tag--six">Six</span>
                          ) : token.outcome === 'four' ? (
                            <span className="feed-event-tag feed-event-tag--four">Four</span>
                          ) : token.outcome === 'wicket' ? (
                            <span className="feed-event-tag feed-event-tag--wicket">Out</span>
                          ) : null}
                        </div>
                        <span className="meta-text mono" style={{ fontSize: 11 }}>
                          #{ball.seq}
                          {ball.commentarySource === 'groq'
                            ? ' · Groq'
                            : ball.commentarySource === 'gemini'
                              ? ' · Gemini'
                              : ''}
                        </span>
                      </div>

                      <p
                        style={{
                          margin: '4px 0 0 0',
                          fontSize: 14,
                          color: 'var(--color-ink-2)',
                          lineHeight: 1.5,
                        }}
                      >
                        {cleanCommentary(ball)}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="feed-fade" aria-hidden="true" />
        </div>
      )}
    </section>
  );
}
