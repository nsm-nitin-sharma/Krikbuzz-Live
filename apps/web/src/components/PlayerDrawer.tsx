'use client';

import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import type { BallEvent, MatchSummary } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';

export interface SelectedPlayer {
  role: 'batter' | 'bowler';
  name: string;
}

interface PlayerDrawerProps {
  player: SelectedPlayer | null;
  match: MatchSummary | null;
  balls: BallEvent[];
  onClose: () => void;
  onSelectBall?: (seq: number) => void;
}

export function PlayerDrawer({ player, match, balls, onClose, onSelectBall }: PlayerDrawerProps) {
  useEffect(() => {
    if (!player) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player, onClose]);

  const data = useMemo(() => {
    if (!player || !match) return null;
    const cycleBalls = balls
      .filter((b) => b.matchCycle === match.matchCycle && b.innings === match.currentInnings)
      .sort((a, b) => a.seq - b.seq);

    if (player.role === 'batter') {
      const line = match.scorecard.batters.find((b) => b.name === player.name);
      const faced = cycleBalls.filter((b) => b.striker === player.name);
      const counted = faced.filter((b) => b.extraType !== 'wide');
      const dots = counted.filter((b) => b.runsBatter === 0 && !b.isWicket).length;
      const boundaries = counted.filter((b) => b.runsBatter === 4 || b.runsBatter === 6).length;
      const dotPct = counted.length > 0 ? Math.round((dots / counted.length) * 100) : 0;
      const bndPct = counted.length > 0 ? Math.round((boundaries / counted.length) * 100) : 0;

      const byOver = new Map<number, number>();
      for (const b of faced) {
        byOver.set(b.over, (byOver.get(b.over) ?? 0) + b.runsBatter);
      }
      return {
        role: 'batter' as const,
        line,
        deliveries: [...faced].reverse(),
        dotPct,
        bndPct,
        byOver: Array.from(byOver.entries()).sort((a, b) => a[0] - b[0]),
      };
    }

    const line = match.scorecard.bowlers.find((b) => b.name === player.name);
    const bowled = cycleBalls.filter((b) => b.bowler === player.name);
    const dots = bowled.filter((b) => b.totalRuns === 0 && b.isLegal).length;
    const legalCount = bowled.filter((b) => b.isLegal).length;
    const extras = bowled.reduce(
      (sum, b) => sum + (b.extraType === 'bye' || b.extraType === 'leg_bye' ? 0 : b.runsExtras),
      0,
    );
    const dotPct = legalCount > 0 ? Math.round((dots / legalCount) * 100) : 0;
    const byOver = new Map<number, number>();
    for (const b of bowled) {
      const charged = b.extraType === 'bye' || b.extraType === 'leg_bye' ? 0 : b.runsExtras;
      byOver.set(b.over, (byOver.get(b.over) ?? 0) + b.runsBatter + charged);
    }

    return {
      role: 'bowler' as const,
      line,
      deliveries: [...bowled].reverse(),
      dotPct,
      extras,
      byOver: Array.from(byOver.entries()).sort((a, b) => a[0] - b[0]),
    };
  }, [player, match, balls]);

  if (!player || !match || !data) return null;

  const maxOverVal = Math.max(6, ...data.byOver.map(([, v]) => v));

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="player-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`${player.name} match breakdown`}
      >
        <div className="drawer-head">
          <div>
            <h2 className="drawer-title">{player.name}</h2>
            <p className="meta-text" style={{ margin: '2px 0 0 0' }}>
              {data.role === 'batter' ? 'Batter' : 'Bowler'}, Innings {match.currentInnings}
            </p>
          </div>
          <button
            type="button"
            className="dock-btn"
            onClick={onClose}
            aria-label="Close player card"
          >
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="drawer-stats">
          {data.role === 'batter' && data.line ? (
            <>
              <div className="drawer-stat">
                <span className="meta-text">Runs</span>
                <strong className="mono drawer-stat-val">
                  {data.line.runs} <span className="meta-text">({data.line.balls})</span>
                </strong>
              </div>
              <div className="drawer-stat">
                <span className="meta-text">Strike rate</span>
                <strong className="mono drawer-stat-val">{data.line.strikeRate.toFixed(1)}</strong>
              </div>
              <div className="drawer-stat">
                <span className="meta-text">Dot %</span>
                <strong className="mono drawer-stat-val">{data.dotPct}%</strong>
              </div>
              <div className="drawer-stat">
                <span className="meta-text">4s / 6s</span>
                <strong className="mono drawer-stat-val">
                  {data.line.fours} / {data.line.sixes}
                </strong>
              </div>
            </>
          ) : data.role === 'bowler' && data.line ? (
            <>
              <div className="drawer-stat">
                <span className="meta-text">Figures</span>
                <strong className="mono drawer-stat-val">
                  {data.line.wickets}/{data.line.runsConceded}
                </strong>
              </div>
              <div className="drawer-stat">
                <span className="meta-text">Economy</span>
                <strong className="mono drawer-stat-val">{data.line.economy.toFixed(2)}</strong>
              </div>
              <div className="drawer-stat">
                <span className="meta-text">Dot %</span>
                <strong className="mono drawer-stat-val">{data.dotPct}%</strong>
              </div>
              <div className="drawer-stat">
                <span className="meta-text">Overs / Ext</span>
                <strong className="mono drawer-stat-val">
                  {data.line.overs} / {data.extras}
                </strong>
              </div>
            </>
          ) : null}
        </div>

        {data.byOver.length > 0 ? (
          <div className="drawer-section">
            <div className="card-head" style={{ marginBottom: 8 }}>
              <span className="meta-text" style={{ fontWeight: 500, color: 'var(--color-ink)' }}>
                {data.role === 'batter' ? 'Runs scored by over' : 'Runs conceded by over'}
              </span>
              {data.role === 'batter' ? (
                <span className="meta-text mono">Boundary {data.bndPct}%</span>
              ) : null}
            </div>
            <div className="drawer-bars">
              {data.byOver.map(([overNum, val]) => (
                <div key={overNum} className="drawer-bar-row">
                  <span className="meta-text mono">Ov {overNum}</span>
                  <div className="drawer-bar-track" aria-hidden="true">
                    <div
                      className="drawer-bar-fill"
                      style={{ transform: `scaleX(${Math.max(0.04, val / maxOverVal)})` }}
                    />
                  </div>
                  <span className="mono drawer-bar-val">{val}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="drawer-section" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div className="card-head" style={{ marginBottom: 8 }}>
            <span className="meta-text" style={{ fontWeight: 500, color: 'var(--color-ink)' }}>
              Deliveries this innings
            </span>
            <span className="meta-text mono">{data.deliveries.length}</span>
          </div>

          {data.deliveries.length === 0 ? (
            <p className="meta-text" style={{ margin: 0 }}>
              No deliveries recorded for this player in the active innings.
            </p>
          ) : (
            <ul className="drawer-ball-list">
              {data.deliveries.map((b) => {
                const token = toRibbonBall(b);
                return (
                  <li key={b.seq}>
                    <button
                      type="button"
                      className="drawer-ball-btn"
                      onClick={() => {
                        onSelectBall?.(b.seq);
                        onClose();
                      }}
                    >
                      <span className={`feed-orb feed-orb--${token.outcome}`}>{token.label}</span>
                      <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                        <div className="drawer-ball-top">
                          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-ink)' }}>
                            {data.role === 'batter' ? `vs ${b.bowler}` : `to ${b.striker}`}
                          </span>
                          <span className="meta-text mono" style={{ fontSize: 11 }}>
                            {b.over - 1}.{b.ballInOver}
                          </span>
                        </div>
                        <p className="meta-text drawer-ball-copy">
                          {b.commentary ?? `${b.totalRuns} run(s)`}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
