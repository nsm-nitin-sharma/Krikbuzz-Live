'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import type { BallEvent } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';
import type { InningsSummaryItem } from '@/lib/api';

interface BallFeedProps {
  balls: BallEvent[];
  summaries: InningsSummaryItem[];
  matchCycle?: number;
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

export function BallFeed({ balls, summaries, matchCycle, loading, error, selectedSeq }: BallFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [scrolledDown, setScrolledDown] = useState(false);
  const [activeKeyIdx, setActiveKeyIdx] = useState<number | null>(null);
  const scrollRef = useRef<HTMLUListElement | null>(null);

  const cycleSummaries =
    matchCycle !== undefined ? summaries.filter((s) => s.matchCycle === matchCycle) : summaries;

  // Walk chronologically per (cycle, innings) to compute exact running score-at-ball
  const chronological = [...balls].sort((a, b) => a.seq - b.seq);
  const scoreBySeq = new Map<number, { runs: number; wkts: number; legal: number }>();
  const runningState = new Map<string, { runs: number; wkts: number; legal: number }>();
  for (const b of chronological) {
    const key = `${b.matchCycle}-${b.innings}`;
    const st = runningState.get(key) ?? { runs: 0, wkts: 0, legal: 0 };
    st.runs += b.totalRuns;
    if (b.isWicket) st.wkts = Math.min(10, st.wkts + 1);
    if (b.isLegal) st.legal += 1;
    runningState.set(key, st);
    scoreBySeq.set(b.seq, { runs: st.runs, wkts: st.wkts, legal: st.legal });
  }

  const sortedAll = [...balls].sort((a, b) => b.seq - a.seq);
  const filtered = sortedAll.filter((b) => {
    if (filter === 'boundaries') return b.runsBatter >= 4;
    if (filter === 'wickets') return b.isWicket;
    if (filter === 'extras') return b.extraType !== 'none';
    return true;
  });

  // Keyboard J/K navigation through commentary rows
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return;
      if (filtered.length === 0) return;
      if (e.key === 'j' || e.key === 'J') {
        setActiveKeyIdx((prev) => {
          const next = prev === null ? 0 : Math.min(filtered.length - 1, prev + 1);
          const seq = filtered[next]?.seq;
          if (seq) document.getElementById(`ball-seq-${seq}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          return next;
        });
      } else if (e.key === 'k' || e.key === 'K') {
        setActiveKeyIdx((prev) => {
          const next = prev === null ? 0 : Math.max(0, prev - 1);
          const seq = filtered[next]?.seq;
          if (seq) document.getElementById(`ball-seq-${seq}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filtered]);

  const latestSeq = sortedAll[0]?.seq ?? 0;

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

      {/* G2: Refined Innings Summary with numbered badges (scoped to current cycle) */}
      {cycleSummaries.length > 0 && filter === 'all' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {cycleSummaries.slice(0, 1).map((sum) => (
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
          {scrolledDown && latestSeq > 0 ? (
            <button
              type="button"
              className="feed-jump-live"
              onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              <ArrowUp size={13} strokeWidth={1.75} aria-hidden="true" />
              <span className="mono">Latest · #{latestSeq}</span>
            </button>
          ) : null}
          <ul
            ref={scrollRef}
            className="timeline-list feed-scroll"
            onScroll={(e) => setScrolledDown(e.currentTarget.scrollTop > 120)}
          >
            {filtered.map((ball, idx) => {
              const token = toRibbonBall(ball);
              const snap = scoreBySeq.get(ball.seq);
              const prev = filtered[idx - 1];
              const showOverHeader =
                filter === 'all' &&
                ball.isLegal &&
                ball.ballInOver === 6 &&
                (!prev || prev.over !== ball.over || prev.innings !== ball.innings);
              const overInfo = overMap.get(`${ball.matchCycle}-${ball.innings}-${ball.over}`);
              const endRR = snap && snap.legal > 0 ? ((snap.runs * 6) / snap.legal).toFixed(2) : null;

              const rowTone =
                token.outcome === 'wicket'
                  ? ' timeline-row--wicket'
                  : token.outcome === 'six'
                    ? ' timeline-row--six'
                    : token.outcome === 'four'
                      ? ' timeline-row--four'
                      : '';
              const freshCls = idx === 0 && filter === 'all' ? ' timeline-row--fresh' : '';
              const selectedCls =
                selectedSeq === ball.seq || activeKeyIdx === idx ? ' timeline-row--selected' : '';

              return (
                <li key={ball.seq} id={`ball-seq-${ball.seq}`}>
                  {showOverHeader && overInfo ? (
                    <div className="feed-over-header">
                      <span style={{ fontWeight: 600 }}>
                        Over {ball.over} complete · {overInfo.runs} {overInfo.runs === 1 ? 'run' : 'runs'}
                        {overInfo.wickets > 0 ? ` · ${overInfo.wickets} wkt` : ''}
                        {snap ? ` · ${snap.runs}/${snap.wkts}` : ''}
                        {endRR ? ` · RR ${endRR}` : ''}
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
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          {snap ? (
                            <span className="feed-score-pill mono">
                              {snap.runs}/{snap.wkts}
                            </span>
                          ) : null}
                          <span className="meta-text mono" style={{ fontSize: 11 }}>
                            #{ball.seq}
                            {ball.commentarySource === 'groq'
                              ? ' · Groq'
                              : ball.commentarySource === 'gemini'
                                ? ' · Gemini'
                                : ''}
                          </span>
                        </div>
                      </div>

                      <p
                        key={`${ball.seq}-${ball.commentarySource}`}
                        className={`feed-prose${ball.commentarySource !== 'deterministic' ? ' commentary-morph' : ''}`}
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
