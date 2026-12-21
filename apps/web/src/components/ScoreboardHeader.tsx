'use client';

import { useEffect, useState } from 'react';
import type { BallEvent, MatchSummary } from '@krikbuzz/shared';
import type { ConnectionState } from '@/hooks/useMatchStream';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';

interface ScoreboardHeaderProps {
  match: MatchSummary | null;
  latestBall: BallEvent | null;
  loading: boolean;
  connection: ConnectionState;
  lastSeq: number;
  offlineSavedAt: string | null;
}

export function ScoreboardHeader({
  match,
  latestBall,
  loading,
  connection,
  lastSeq,
  offlineSavedAt,
}: ScoreboardHeaderProps) {
  const [flash, setFlash] = useState<{ kind: 'four' | 'six' | 'wicket'; label: string } | null>(null);

  useEffect(() => {
    if (!latestBall) return;
    if (latestBall.isWicket) {
      setFlash({
        kind: 'wicket',
        label: `Wicket · ${latestBall.striker} ${latestBall.wicketType} b ${latestBall.bowler}`,
      });
    } else if (latestBall.runsBatter === 6) {
      setFlash({
        kind: 'six',
        label: `Six · ${latestBall.striker} clears the boundary off ${latestBall.bowler}`,
      });
    } else if (latestBall.runsBatter === 4) {
      setFlash({
        kind: 'four',
        label: `Four · ${latestBall.striker} finds the rope off ${latestBall.bowler}`,
      });
    } else {
      return;
    }

    const timer = setTimeout(() => setFlash(null), 2400);
    return () => clearTimeout(timer);
  }, [latestBall?.seq]);

  if (loading && !match) {
    return (
      <section className="pavilion-band" aria-label="Loading live scoreboard">
        <div className="pavilion-inner">
          <div className="pavilion-skeleton" style={{ width: '28%' }} />
          <div className="pavilion-skeleton" style={{ width: '48%', height: 64 }} />
          <div className="pavilion-skeleton" style={{ width: '65%' }} />
        </div>
      </section>
    );
  }

  if (!match) {
    return (
      <section className="pavilion-band">
        <div className="pavilion-inner">
          <p className="pavilion-sub" style={{ margin: 0 }}>
            No match data available yet.
          </p>
        </div>
      </section>
    );
  }

  const sc = match.scorecard;
  const activeBatters = sc.batters.filter((b) => !b.isOut).slice(-2);
  const currentBowler = sc.bowlers[sc.bowlers.length - 1];
  const legalInRibbon = sc.currentOverBalls.filter((b) => b.isLegal).length;
  const emptySlots = Math.max(0, 6 - legalInRibbon);
  const displayOverNum = sc.currentOverStarted
    ? sc.currentOver
    : Math.max(1, sc.currentOver - (sc.legalBalls > 0 ? 1 : 0));
  const overRuns = sc.oversSummary.find((o) => o.over === displayOverNum)?.runs ?? 0;

  const bandClass =
    flash?.kind === 'wicket'
      ? 'pavilion-band pavilion-band--wicket'
      : flash?.kind === 'four'
        ? 'pavilion-band pavilion-band--four'
        : 'pavilion-band';

  const statusClass =
    connection === 'live'
      ? 'pavilion-status pavilion-status--live'
      : connection === 'replaying' || connection === 'connecting'
        ? 'pavilion-status pavilion-status--warn'
        : 'pavilion-status pavilion-status--err';

  const statusLabel =
    connection === 'live'
      ? `Live · #${lastSeq}`
      : connection === 'replaying'
        ? `Syncing · #${lastSeq}`
        : connection === 'connecting'
          ? 'Connecting'
          : `Offline · #${lastSeq}`;

  return (
    <section className={bandClass} aria-label="Live pavilion scoreboard">
      <div className="pavilion-inner">
        <div className="pavilion-grid">
          {/* Monumental Left Score Block */}
          <div>
            <div className="pavilion-eyeline">
              <span className={statusClass} role="status" aria-live="polite">
                {connection === 'live' ? (
                  <Wifi size={12} strokeWidth={1.75} aria-hidden="true" />
                ) : connection === 'offline' ? (
                  <WifiOff size={12} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <RefreshCw size={12} strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{statusLabel}</span>
              </span>
              <span>
                Innings {match.currentInnings} of 2 · {match.oversPerInnings}-over simulation
              </span>
            </div>

            <div className="pavilion-score-row" aria-live="polite" aria-atomic="true">
              <span className="pavilion-team">{sc.battingTeam}</span>
              <span className="pavilion-runs">
                {sc.runs}/{sc.wickets}
              </span>
              <span className="pavilion-overs">{sc.overs} ov</span>
            </div>

            {flash ? (
              <div className={`moment-flash moment-flash--${flash.kind}`} role="status">
                <span>{flash.label}</span>
              </div>
            ) : match.resultText ? (
              <p className="pavilion-sub" style={{ color: 'var(--color-brass-bright)' }}>
                {match.resultText}
              </p>
            ) : match.target !== null ? (
              <p className="pavilion-sub">
                Target <span className="mono">{match.target}</span> · Need{' '}
                <span className="mono">{Math.max(0, match.target - sc.runs)}</span> from{' '}
                <span className="mono">{Math.max(0, match.oversPerInnings * 6 - sc.legalBalls)}</span> balls
              </p>
            ) : match.status === 'innings_break' ? (
              <p className="pavilion-sub" style={{ color: 'var(--color-brass-bright)' }}>
                Innings break · Second innings resumes shortly
              </p>
            ) : (
              <p className="pavilion-sub">
                {sc.battingTeam} batting against {sc.bowlingTeam}
              </p>
            )}
          </div>

          {/* Right Crease Duel & Telemetry */}
          <div className="pavilion-duel">
            {activeBatters.map((b, i) => (
              <div key={b.name} className="duel-row">
                <span className={i === 0 ? 'duel-name' : 'duel-name duel-name--muted'}>
                  {b.name}{i === 0 ? '*' : ''}
                </span>
                <span className="duel-stat">
                  {b.runs} ({b.balls})
                </span>
              </div>
            ))}
            {currentBowler ? (
              <div className="duel-row" style={{ marginTop: 2 }}>
                <span className="duel-name--muted" style={{ fontSize: 13 }}>
                  {currentBowler.name}
                </span>
                <span className="duel-stat" style={{ color: 'var(--color-brass-bright)' }}>
                  {currentBowler.wickets}/{currentBowler.runsConceded} ({currentBowler.overs})
                </span>
              </div>
            ) : null}

            <div className="telemetry-strip">
              <div className="telemetry-item">
                <span className="telemetry-label">Run rate</span>
                <span className="telemetry-val">{sc.runRate.toFixed(2)}</span>
              </div>
              {match.target !== null && sc.legalBalls < match.oversPerInnings * 6 ? (
                <div className="telemetry-item">
                  <span className="telemetry-label">Required</span>
                  <span className="telemetry-val">
                    {(
                      (Math.max(0, match.target - sc.runs) * 6) /
                      Math.max(1, match.oversPerInnings * 6 - sc.legalBalls)
                    ).toFixed(2)}
                  </span>
                </div>
              ) : null}
              <div className="telemetry-item">
                <span className="telemetry-label">This over</span>
                <span className="telemetry-val">{overRuns} runs</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">Extras</span>
                <span className="telemetry-val">{sc.extras.total}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Signature Live Over Disc Rail */}
        <div className="pavilion-over-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: 12, color: 'var(--color-pavilion-muted)' }}>
              Over {displayOverNum}
            </span>
            <div className="over-ribbon" aria-label="Current over deliveries">
              {sc.currentOverBalls.map((b) => (
                <span
                  key={b.seq}
                  className={`ball-disc ribbon-enter ball-disc--${b.outcome}`}
                  title={`Delivery #${b.seq}`}
                >
                  {b.label}
                </span>
              ))}
              {Array.from({ length: emptySlots }).map((_, idx) => (
                <span key={`slot-${idx}`} className="ball-disc ball-disc--empty" aria-hidden="true">
                  ·
                </span>
              ))}
            </div>
          </div>

          <span className="mono" style={{ fontSize: 12, color: 'var(--color-pavilion-muted)' }}>
            Cycle {match.matchCycle} · Seq #{lastSeq}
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
