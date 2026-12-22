'use client';

import { useEffect, useState } from 'react';
import type { BallEvent, MatchSummary } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';
import type { ConnectionState } from '@/hooks/useMatchStream';
import { useRollingNumber } from '@/hooks/useRollingNumber';
import { Maximize2, Minimize2, RefreshCw, Wifi, WifiOff } from 'lucide-react';

interface ScoreboardHeaderProps {
  match: MatchSummary | null;
  balls: BallEvent[];
  latestBall: BallEvent | null;
  loading: boolean;
  connection: ConnectionState;
  lastSeq: number;
  offlineSavedAt: string | null;
  cinemaMode?: boolean;
  onToggleCinema?: () => void;
  onSelectBall?: (seq: number) => void;
}

export function ScoreboardHeader({
  match,
  balls,
  latestBall,
  loading,
  connection,
  lastSeq,
  offlineSavedAt,
  cinemaMode = false,
  onToggleCinema,
  onSelectBall,
}: ScoreboardHeaderProps) {
  const [flash, setFlash] = useState<{
    kind: 'four' | 'six' | 'wicket';
    tag: string;
    detail: string;
  } | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const animatedRuns = useRollingNumber(match?.scorecard.runs ?? 0, 340);

  useEffect(() => {
    if (!latestBall) return;
    if (latestBall.isWicket) {
      setFlash({
        kind: 'wicket',
        tag: 'Wicket',
        detail: `${latestBall.striker} ${latestBall.wicketType} b ${latestBall.bowler}`,
      });
    } else if (latestBall.runsBatter === 6) {
      setFlash({
        kind: 'six',
        tag: 'Six',
        detail: `${latestBall.striker} clears the rope`,
      });
    } else if (latestBall.runsBatter === 4) {
      setFlash({
        kind: 'four',
        tag: 'Four',
        detail: `${latestBall.striker} finds the boundary`,
      });
    } else {
      return;
    }
    const timer = setTimeout(() => setFlash(null), 2600);
    return () => clearTimeout(timer);
  }, [latestBall?.seq]);

  if (loading && !match) {
    return (
      <section className="stadium-stage" aria-label="Loading live scoreboard">
        <div className="stage-content">
          <div className="skeleton" style={{ width: '22%', opacity: 0.25 }} />
          <div className="skeleton" style={{ width: '42%', height: 68, opacity: 0.2 }} />
          <div className="skeleton" style={{ width: '64%', opacity: 0.18 }} />
        </div>
      </section>
    );
  }

  if (!match) return null;

  const sc = match.scorecard;
  const activeBatters = sc.batters.filter((b) => !b.isOut).slice(-2);
  const currentBowler = sc.bowlers[sc.bowlers.length - 1];
  const legalInOver = sc.currentOverBalls.filter((b) => b.isLegal).length;
  const emptySlots = Math.max(0, 6 - legalInOver);
  const displayOverNum = sc.currentOverStarted
    ? sc.currentOver
    : Math.max(1, sc.currentOver - (sc.legalBalls > 0 ? 1 : 0));

  const ballsLeft = Math.max(0, match.oversPerInnings * 6 - sc.legalBalls);
  const projected = sc.legalBalls >= 3 ? Math.round(sc.runRate * match.oversPerInnings) : null;
  const requiredRR =
    match.target !== null && ballsLeft > 0
      ? Number(((Math.max(0, match.target - sc.runs) * 6) / ballsLeft).toFixed(2))
      : null;
  const maxRateScale = Math.max(12, sc.runRate * 1.25, (requiredRR ?? 0) * 1.25);

  const ringR = 20;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.min(1, legalInOver / 6));

  const cycleBalls = balls
    .filter((b) => b.matchCycle === match.matchCycle && b.innings === match.currentInnings)
    .sort((a, b) => a.seq - b.seq);

  let runningRuns = 0;
  let runningWkts = 0;
  const scrubEntries = cycleBalls.map((b, idx) => {
    runningRuns += b.totalRuns;
    if (b.isWicket) runningWkts = Math.min(10, runningWkts + 1);
    const prev = idx > 0 ? cycleBalls[idx - 1] ?? null : null;
    const isNewOver = prev !== null && b.over > prev.over;
    return { ball: b, runs: runningRuns, wkts: runningWkts, isNewOver };
  });

  let partRuns = 0;
  let partBalls = 0;
  for (let i = cycleBalls.length - 1; i >= 0; i -= 1) {
    const b = cycleBalls[i]!;
    if (b.isWicket) break;
    partRuns += b.totalRuns;
    if (b.isLegal) partBalls += 1;
  }

  const hoveredEntry = hoveredIdx !== null ? scrubEntries[hoveredIdx] ?? null : null;

  const badgeClass =
    connection === 'live'
      ? 'stage-badge stage-badge--live'
      : connection === 'offline'
        ? 'stage-badge stage-badge--err'
        : 'stage-badge';

  const statusLabel =
    connection === 'live'
      ? `Live · #${lastSeq}`
      : connection === 'replaying'
        ? `Syncing · #${lastSeq}`
        : connection === 'connecting'
          ? 'Connecting'
          : `Offline · #${lastSeq}`;

  return (
    <section
      id="stadium-stage-anchor"
      className={`stadium-stage${cinemaMode ? ' stadium-stage--cinema' : ''}`}
      aria-label="Live stadium match stage"
    >
      <img
        src="/stadium-hero.jpg"
        alt="Twilight cricket stadium outfield under warm floodlights"
        className="stage-photo"
        loading="eager"
        decoding="async"
      />
      <div className="stage-scrim" aria-hidden="true" />
      <div
        className={`stage-mood${flash ? ` stage-mood--${flash.kind}` : ''}`}
        aria-hidden="true"
      />
      <div className="stage-rim" aria-hidden="true" />

      {flash ? (
        <div className={`moment-slam moment-slam--${flash.kind}`} role="status" aria-live="assertive">
          <span className="moment-slam-word">{flash.tag}</span>
          <span className="moment-slam-sub">{flash.detail}</span>
        </div>
      ) : null}

      <div className="stage-content">
        <div className="stage-top-row">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className={badgeClass} role="status" aria-live="polite">
              {connection === 'live' ? (
                <Wifi size={12} strokeWidth={1.75} aria-hidden="true" />
              ) : connection === 'offline' ? (
                <WifiOff size={12} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <RefreshCw size={12} strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{statusLabel}</span>
            </span>
            <span className="stage-context" style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap' }}>
              <span>{match.teamA} vs {match.teamB}</span>
              <span>Innings {match.currentInnings} of 2</span>
              <span>{match.oversPerInnings} ov</span>
            </span>
          </div>

          {onToggleCinema ? (
            <button
              type="button"
              className="cinema-btn"
              onClick={onToggleCinema}
              aria-label={cinemaMode ? 'Exit theater view' : 'Expand theater view'}
              title="Toggle theater mode (F)"
            >
              {cinemaMode ? (
                <Minimize2 size={13} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Maximize2 size={13} strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{cinemaMode ? 'Exit theater' : 'Theater'}</span>
            </button>
          ) : null}
        </div>

        <div className="stage-main">
          <div>
            <p className="stage-team-kicker">
              <span className="team-code">{sc.battingTeam}</span>
              <span style={{ opacity: 0.65 }}> vs {sc.bowlingTeam}</span>
            </p>
            <div className="stage-score-line" aria-live="polite" aria-atomic="true">
              <span className="stage-runs broadcast-num">
                {animatedRuns}/{sc.wickets}
              </span>
              <span className="stage-overs">({sc.overs})</span>
            </div>

            {match.resultText ? (
              <p className="stage-caption" style={{ color: 'var(--color-six-light)', fontWeight: 500 }}>
                {match.resultText}
              </p>
            ) : match.target !== null ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p className="stage-caption">
                  Need <span className="mono">{Math.max(0, match.target - sc.runs)}</span> from{' '}
                  <span className="mono">{ballsLeft}</span> balls · Target{' '}
                  <span className="mono">{match.target}</span>
                </p>
                {requiredRR !== null && match.status === 'live' ? (
                  <div
                    className="chase-bar-wrap"
                    aria-label={`Current run rate ${sc.runRate.toFixed(2)} versus required ${requiredRR.toFixed(2)}`}
                  >
                    <div className="chase-bar-track">
                      <span
                        className="chase-marker-lane"
                        style={{
                          transform: `translateX(${Math.min(96, (requiredRR / maxRateScale) * 100)}%)`,
                        }}
                      >
                        <span
                          className="chase-marker-dot chase-marker-dot--req"
                          title={`Required rate ${requiredRR.toFixed(2)}`}
                        />
                      </span>
                      <span
                        className="chase-marker-lane"
                        style={{
                          transform: `translateX(${Math.min(96, (sc.runRate / maxRateScale) * 100)}%)`,
                        }}
                      >
                        <span
                          className="chase-marker-dot chase-marker-dot--cur"
                          title={`Current rate ${sc.runRate.toFixed(2)}`}
                        />
                      </span>
                    </div>
                    <div className="chase-bar-meta mono">
                      <span>CRR {sc.runRate.toFixed(2)}</span>
                      <span>RRR {requiredRR.toFixed(2)}</span>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : match.status === 'innings_break' ? (
              <p className="stage-caption" style={{ color: 'var(--color-six-light)' }}>
                Innings break · Second innings resumes shortly
              </p>
            ) : (
              <p className="stage-caption">
                Run rate <span className="mono">{sc.runRate.toFixed(2)}</span>
                {projected !== null ? (
                  <>
                    {' · '}Projected <span className="mono">{projected}</span>
                  </>
                ) : null}
                {' · '}Extras <span className="mono">{sc.extras.total}</span>
              </p>
            )}
          </div>

          <div className="over-ring-box">
            <svg width="48" height="48" viewBox="0 0 48 48" aria-label={`Over ${displayOverNum}`}>
              <circle
                cx="24"
                cy="24"
                r={ringR}
                fill="none"
                stroke="rgba(245,246,243,0.18)"
                strokeWidth="3"
              />
              <circle
                cx="24"
                cy="24"
                r={ringR}
                fill="none"
                stroke="var(--color-six-light)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 24 24)"
                style={{ transition: 'stroke-dashoffset 320ms var(--ease-out)' }}
              />
              <text
                x="24"
                y="19"
                textAnchor="middle"
                fontSize="7"
                fontWeight="600"
                letterSpacing="0.08em"
                fill="var(--color-stage-muted)"
                fontFamily="var(--font-mono)"
              >
                OV
              </text>
              <text
                x="24"
                y="32"
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill="var(--color-stage-ink)"
                fontFamily="var(--font-mono)"
              >
                {displayOverNum}
              </text>
            </svg>
            <div className="sphere-row" aria-label="Current over deliveries">
              {sc.currentOverBalls.map((b) => (
                <span
                  key={b.seq}
                  className={`ball-sphere sphere-enter ball-sphere--${b.outcome}`}
                  title={`Delivery #${b.seq}`}
                >
                  {b.label}
                </span>
              ))}
              {Array.from({ length: emptySlots }).map((_, idx) => (
                <span
                  key={`empty-${idx}`}
                  className="ball-sphere ball-sphere--empty"
                  aria-hidden="true"
                >
                  ·
                </span>
              ))}
            </div>
          </div>

          <div className="crease-glass">
            {activeBatters.map((b, i) => (
              <div key={b.name} className="crease-row">
                <span className={i === 0 ? 'crease-name' : 'crease-muted'}>
                  {b.name}
                  {i === 0 ? '*' : ''}
                </span>
                <span className="crease-fig">
                  {b.runs} <span className="crease-muted">({b.balls})</span>
                </span>
              </div>
            ))}
            {activeBatters.length === 1 && sc.wickets < 10 && match.status !== 'completed' ? (
              <div className="crease-row">
                <span className="crease-muted" style={{ fontSize: 13 }}>
                  Next batter
                </span>
                <span className="crease-muted" style={{ fontSize: 12 }}>
                  to face
                </span>
              </div>
            ) : null}
            {currentBowler ? (
              <>
                <div className="crease-divider" />
                <div className="crease-row">
                  <span className="crease-muted" style={{ fontSize: 13 }}>
                    {currentBowler.name}
                  </span>
                  <span className="crease-fig" style={{ color: 'var(--color-six-light)' }}>
                    {currentBowler.wickets}/{currentBowler.runsConceded} ({currentBowler.overs})
                  </span>
                </div>
              </>
            ) : null}
            {partBalls > 0 || partRuns > 0 ? (
              <div className="crease-row crease-partnership">
                <span className="crease-muted">Partnership</span>
                <span className="crease-fig">
                  {partRuns} <span className="crease-muted">({partBalls})</span>
                </span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="scrubber-bar">
          <div className="scrubber-dots" role="group" aria-label="Innings delivery scrubber">
            {scrubEntries.length === 0 ? (
              <span className="stage-context">Waiting for first delivery</span>
            ) : (
              scrubEntries.map((entry, idx) => {
                const { ball: b, runs, wkts, isNewOver } = entry;
                const token = toRibbonBall(b);
                return (
                  <span key={b.seq} className="scrub-unit">
                    {isNewOver ? <span className="scrub-divider" aria-hidden="true" /> : null}
                    <button
                      type="button"
                      className={`scrub-pip scrub-pip--${token.outcome}${
                        hoveredIdx === idx ? ' scrub-pip--active' : ''
                      }`}
                      title={`Ov ${b.over - 1}.${b.ballInOver} · ${sc.battingTeam} ${runs}/${wkts} · ${b.striker}: ${token.label}`}
                      aria-label={`Jump to delivery ${b.over - 1}.${b.ballInOver}, score ${runs} for ${wkts}`}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onFocus={() => setHoveredIdx(idx)}
                      onBlur={() => setHoveredIdx(null)}
                      onClick={() => onSelectBall?.(b.seq)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowRight' && idx < scrubEntries.length - 1) {
                          setHoveredIdx(idx + 1);
                          (
                            e.currentTarget.parentElement?.nextElementSibling?.querySelector(
                              'button',
                            ) as HTMLButtonElement | null
                          )?.focus();
                        } else if (e.key === 'ArrowLeft' && idx > 0) {
                          setHoveredIdx(idx - 1);
                          (
                            e.currentTarget.parentElement?.previousElementSibling?.querySelector(
                              'button',
                            ) as HTMLButtonElement | null
                          )?.focus();
                        }
                      }}
                    />
                  </span>
                );
              })
            )}
          </div>
          <span className={`mono scrub-readout${hoveredEntry ? ' scrub-readout--live' : ''}`}>
            {hoveredEntry
              ? `Ov ${hoveredEntry.ball.over - 1}.${hoveredEntry.ball.ballInOver} · ${sc.battingTeam} ${hoveredEntry.runs}/${hoveredEntry.wkts} · ${toRibbonBall(hoveredEntry.ball).label} · ${hoveredEntry.ball.striker} off ${hoveredEntry.ball.bowler}`
              : `${scrubEntries.length} balls in innings · hover pip to preview`}
          </span>
        </div>

        {offlineSavedAt ? (
          <div className="banner banner--warn" role="status">
            <span>Offline snapshot saved at {new Date(offlineSavedAt).toLocaleTimeString()}</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
