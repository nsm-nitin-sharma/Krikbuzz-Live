'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import type { ConnectionState } from '@/hooks/useMatchStream';
import { Wifi, WifiOff, RefreshCw } from 'lucide-react';

interface ScoreboardHeaderProps {
  match: MatchSummary | null;
  loading: boolean;
  connection: ConnectionState;
  lastSeq: number;
  offlineSavedAt: string | null;
}

export function ScoreboardHeader({
  match,
  loading,
  connection,
  lastSeq,
  offlineSavedAt,
}: ScoreboardHeaderProps) {
  if (loading && !match) {
    return (
      <section className="surface surface-pad scoreboard" aria-label="Loading live scoreboard">
        <div className="skeleton" style={{ width: '40%' }} />
        <div className="skeleton" style={{ width: '55%', height: 42 }} />
        <div className="skeleton" style={{ width: '70%' }} />
      </section>
    );
  }

  if (!match) {
    return (
      <section className="surface surface-pad">
        <p className="meta-text" style={{ margin: 0 }}>
          No match data available yet.
        </p>
      </section>
    );
  }

  const sc = match.scorecard;
  const activeBatters = sc.batters.filter((b) => !b.isOut).slice(-2);
  const currentBowler = sc.bowlers[sc.bowlers.length - 1];

  const legalInRibbon = sc.currentOverBalls.filter((b) => b.isLegal).length;
  const emptySlots = Math.max(0, 6 - legalInRibbon);

  const chipClass =
    connection === 'live'
      ? 'status-chip status-chip--live'
      : connection === 'replaying' || connection === 'connecting'
        ? 'status-chip status-chip--warn'
        : 'status-chip status-chip--err';

  const statusLabel =
    connection === 'live'
      ? `Live · #${lastSeq}`
      : connection === 'replaying'
        ? `Catching up · #${lastSeq}`
        : connection === 'connecting'
          ? 'Connecting'
          : `Offline · #${lastSeq}`;

  return (
    <section className="surface surface-pad scoreboard" aria-label="Live scoreboard">
      <div className="scoreboard-top">
        <div>
          <p className="score-team-label">
            <span>{sc.battingTeam}</span>
            <span className="meta-text">vs {sc.bowlingTeam}</span>
            <span className="meta-text">
              Innings {match.currentInnings} of 2 · {match.oversPerInnings} ov
            </span>
          </p>
          <p className="score-figure" aria-live="polite" aria-atomic="true">
            {sc.runs}/{sc.wickets}
            <span className="score-overs">({sc.overs})</span>
          </p>
          {match.resultText ? (
            <p className="meta-text" style={{ margin: '6px 0 0 0', color: 'var(--color-ink)' }}>
              {match.resultText}
            </p>
          ) : match.target !== null ? (
            <p className="meta-text" style={{ margin: '6px 0 0 0' }}>
              Target {match.target} · Need {Math.max(0, match.target - sc.runs)} from{' '}
              {Math.max(0, match.oversPerInnings * 6 - sc.legalBalls)} balls
            </p>
          ) : match.status === 'innings_break' ? (
            <p className="meta-text" style={{ margin: '6px 0 0 0' }}>
              Innings break · Next innings starting shortly
            </p>
          ) : null}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 12 }}>
          <span className={chipClass} role="status" aria-live="polite">
            {connection === 'live' ? (
              <Wifi size={14} strokeWidth={1.5} aria-hidden="true" />
            ) : connection === 'offline' ? (
              <WifiOff size={14} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>{statusLabel}</span>
          </span>

          <div className="score-metrics">
            <div className="metric">
              <span className="metric-label">Run rate</span>
              <span className="metric-value">{sc.runRate.toFixed(2)}</span>
            </div>
            {match.target !== null && sc.legalBalls < match.oversPerInnings * 6 ? (
              <div className="metric">
                <span className="metric-label">Required</span>
                <span className="metric-value">
                  {(
                    (Math.max(0, match.target - sc.runs) * 6) /
                    Math.max(1, match.oversPerInnings * 6 - sc.legalBalls)
                  ).toFixed(2)}
                </span>
              </div>
            ) : null}
            <div className="metric">
              <span className="metric-label">Extras</span>
              <span className="metric-value">{sc.extras.total}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Signature Detail: Live Over Ribbon */}
      <div className="over-ribbon-wrap">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span className="meta-text mono">
            Over {sc.currentOverStarted ? sc.currentOver : Math.max(1, sc.currentOver - (sc.legalBalls > 0 ? 1 : 0))}
          </span>
          <div className="over-ribbon" aria-label="Current over deliveries">
            {sc.currentOverBalls.map((b) => (
              <span
                key={b.seq}
                className={`ribbon-ball ribbon-enter ribbon-ball--${b.outcome}`}
                title={`Ball #${b.seq}`}
              >
                {b.label}
              </span>
            ))}
            {Array.from({ length: emptySlots }).map((_, idx) => (
              <span key={`slot-${idx}`} className="ribbon-ball ribbon-ball--empty" aria-hidden="true">
                ·
              </span>
            ))}
          </div>
        </div>

        <div className="meta-text" style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {activeBatters.map((b) => (
            <span key={b.name} className="mono">
              {b.name} {b.runs}({b.balls})
            </span>
          ))}
          {currentBowler ? (
            <span className="mono">
              {currentBowler.name} {currentBowler.wickets}/{currentBowler.runsConceded} ({currentBowler.overs})
            </span>
          ) : null}
        </div>
      </div>

      {offlineSavedAt ? (
        <div className="banner banner--warn" role="status">
          <span>Showing cached offline scorecard saved at {new Date(offlineSavedAt).toLocaleTimeString()}</span>
        </div>
      ) : null}
    </section>
  );
}
