'use client';

import { useEffect, useState } from 'react';
import type { BallEvent, MatchSummary } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';
import type { ConnectionState } from '@/hooks/useMatchStream';
import { useRollingNumber } from '@/hooks/useRollingNumber';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';

interface ScoreboardHeaderProps {
  match: MatchSummary | null;
  balls: BallEvent[];
  latestBall: BallEvent | null;
  loading: boolean;
  connection: ConnectionState;
  lastSeq: number;
  offlineSavedAt: string | null;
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
  onSelectBall,
}: ScoreboardHeaderProps) {
  const [flash, setFlash] = useState<{ kind: 'four' | 'six' | 'wicket'; tag: string; detail: string } | null>(null);
  const [hoveredPip, setHoveredPip] = useState<BallEvent | null>(null);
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

  // Circular SVG over-progress ring geometry
  const ringR = 18;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.min(1, legalInOver / 6));

  const cycleBalls = balls
    .filter((b) => b.matchCycle === match.matchCycle && b.innings === match.currentInnings)
    .sort((a, b) => a.seq - b.seq);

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
    <section className="stadium-stage" aria-label="Live stadium match stage">
      <img
        src="/stadium-hero.jpg"
        alt="Twilight cricket stadium outfield under warm floodlights"
        className="stage-photo"
        loading="eager"
        decoding="async"
      />
      <div className="stage-scrim" aria-hidden="true" />
      <div className="stage-rim" aria-hidden="true" />

      <div className="stage-content">
        <div className="stage-top-row">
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

        <div className="stage-main">
          {/* Left: Monumental Rolling Score */}
          <div>
            <p className="stage-team-kicker">
              {sc.battingTeam} vs {sc.bowlingTeam}
            </p>
            <div className="stage-score-line" aria-live="polite" aria-atomic="true">
              <span className="stage-runs">
                {animatedRuns}/{sc.wickets}
              </span>
              <span className="stage-overs">({sc.overs})</span>
            </div>

            {flash ? (
              <div className={`stage-moment stage-moment--${flash.kind}`} role="status">
                <span>{flash.tag}</span>
                <span style={{ fontWeight: 400 }}>{flash.detail}</span>
              </div>
            ) : match.resultText ? (
              <p className="stage-caption" style={{ color: 'var(--color-six-light)', fontWeight: 500 }}>
                {match.resultText}
              </p>
            ) : match.target !== null ? (
              <p className="stage-caption">
                Need <span className="mono">{Math.max(0, match.target - sc.runs)}</span> from{' '}
                <span className="mono">{ballsLeft}</span> balls · Target{' '}
                <span className="mono">{match.target}</span>
              </p>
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

          {/* Center: Circular Over Progress Ring + Tactile Ball Spheres */}
          <div className="over-ring-box">
            <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
              <circle
                cx="22"
                cy="22"
                r={ringR}
                fill="none"
                stroke="rgba(245,246,243,0.18)"
                strokeWidth="3"
              />
              <circle
                cx="22"
                cy="22"
                r={ringR}
                fill="none"
                stroke="var(--color-six-light)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 22 22)"
                style={{ transition: 'stroke-dashoffset 320ms var(--ease-out)' }}
              />
              <text
                x="22"
                y="26"
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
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
                <span key={`empty-${idx}`} className="ball-sphere ball-sphere--empty" aria-hidden="true">
                  ·
                </span>
              ))}
            </div>
          </div>

          {/* Right: Frosted Crease Duel */}
          <div className="crease-glass">
            {activeBatters.map((b, i) => (
              <div key={b.name} className="crease-row">
                <span className={i === 0 ? 'crease-name' : 'crease-muted'}>
                  {b.name}{i === 0 ? '*' : ''}
                </span>
                <span className="crease-fig">
                  {b.runs} <span className="crease-muted">({b.balls})</span>
                </span>
              </div>
            ))}
            {currentBowler ? (
              <>
                <div className="crease-divider" />
                <div className="crease-row">
                  <span className="crease-muted" style={{ fontSize: 13 }}>{currentBowler.name}</span>
                  <span className="crease-fig" style={{ color: 'var(--color-six-light)' }}>
                    {currentBowler.wickets}/{currentBowler.runsConceded} ({currentBowler.overs})
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </div>

        {/* Bottom Interactive Ball-by-Ball Scrubber */}
        <div className="scrubber-bar">
          <div className="scrubber-dots" aria-label="Innings delivery scrubber">
            {cycleBalls.length === 0 ? (
              <span className="stage-context">Waiting for first delivery</span>
            ) : (
              cycleBalls.map((b) => {
                const token = toRibbonBall(b);
                return (
                  <button
                    key={b.seq}
                    type="button"
                    className={`scrub-pip scrub-pip--${token.outcome}`}
                    title={`${b.over - 1}.${b.ballInOver} ${b.striker}: ${token.label}`}
                    aria-label={`Jump to delivery ${b.over - 1}.${b.ballInOver}`}
                    onMouseEnter={() => setHoveredPip(b)}
                    onMouseLeave={() => setHoveredPip(null)}
                    onClick={() => onSelectBall?.(b.seq)}
                  />
                );
              })
            )}
          </div>
          <span className="mono" style={{ fontSize: 11, color: 'var(--color-stage-ink-2)' }}>
            {hoveredPip
              ? `${hoveredPip.over - 1}.${hoveredPip.ballInOver} · ${hoveredPip.striker} · ${toRibbonBall(hoveredPip).label}`
              : `${cycleBalls.length} balls in innings · click pip to jump`}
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
