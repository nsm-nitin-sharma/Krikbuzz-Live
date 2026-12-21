'use client';

import { useState } from 'react';
import type { BallEvent, MatchSummary } from '@krikbuzz/shared';

interface MomentumWormProps {
  match: MatchSummary;
  balls: BallEvent[];
  onSelectBall?: (seq: number) => void;
}

/**
 * Interactive SVG Match Momentum Worm (100% grounded in real stored deliveries).
 * Plots cumulative runs across the innings with brass 6 pins, blue 4 ticks, crimson W markers,
 * and the required chase pace line during Innings 2. Zero chart libraries, zero shadows.
 */
export function MomentumWorm({ match, balls, onSelectBall }: MomentumWormProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const cycleBalls = balls
    .filter((b) => b.matchCycle === match.matchCycle && b.innings === match.currentInnings)
    .sort((a, b) => a.seq - b.seq);

  if (cycleBalls.length === 0) {
    return (
      <p className="meta-text" style={{ margin: '8px 0 0 0' }}>
        Momentum curve draws live as deliveries arrive.
      </p>
    );
  }

  const maxLegal = Math.max(6, match.oversPerInnings * 6);
  let cumRuns = 0;
  let legalCount = 0;

  const points: Array<{
    x: number;
    y: number;
    runs: number;
    legal: number;
    ball: BallEvent;
  }> = [];

  const maxY = Math.max(
    24,
    match.target ?? 0,
    cycleBalls.reduce((s, b) => s + b.totalRuns, 0) + 6,
  );

  const W = 380;
  const H = 136;
  const PAD_L = 30;
  const PAD_R = 12;
  const PAD_T = 14;
  const PAD_B = 24;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const xAt = (legal: number) => PAD_L + (Math.min(maxLegal, legal) / maxLegal) * plotW;
  const yAt = (runs: number) => PAD_T + plotH - (Math.min(maxY, runs) / maxY) * plotH;

  for (const ball of cycleBalls) {
    cumRuns += ball.totalRuns;
    if (ball.isLegal) legalCount += 1;
    points.push({
      x: xAt(legalCount),
      y: yAt(cumRuns),
      runs: cumRuns,
      legal: legalCount,
      ball,
    });
  }

  const linePath = [`M ${PAD_L} ${yAt(0)}`, ...points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)].join(
    ' ',
  );
  const lastPt = points[points.length - 1]!;
  const areaPath = `${linePath} L ${lastPt.x.toFixed(1)} ${yAt(0)} L ${PAD_L} ${yAt(0)} Z`;
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span className="meta-text">
          {hovered
            ? `Ov ${hovered.ball.over - 1}.${hovered.ball.ballInOver} · ${hovered.runs} runs (${hovered.ball.striker})`
            : `Innings ${match.currentInnings} cumulative runs`}
        </span>
        <span className="meta-text mono">
          {match.target ? `Target ${match.target}` : `Proj. ${Math.round(match.scorecard.runRate * match.oversPerInnings)}`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height="136"
        role="img"
        aria-label="Match momentum worm chart showing cumulative runs and key events"
        style={{ display: 'block' }}
      >
        <defs>
          <linearGradient id="wormFade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal hairline grid */}
        {[0, 0.5, 1].map((f) => {
          const val = Math.round(f * maxY);
          const y = yAt(val);
          return (
            <g key={f}>
              <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="var(--color-rule)" strokeWidth="1" />
              <text
                x={PAD_L - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="9.5"
                fill="var(--color-muted)"
                fontFamily="var(--font-mono)"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Over ticks on X axis */}
        {Array.from({ length: match.oversPerInnings + 1 }).map((_, ov) => {
          const x = xAt(ov * 6);
          return (
            <text
              key={ov}
              x={x}
              y={H - 6}
              textAnchor="middle"
              fontSize="9.5"
              fill="var(--color-muted)"
              fontFamily="var(--font-mono)"
            >
              {ov === 0 ? '0' : `${ov}`}
            </text>
          );
        })}

        {/* Target chase pace line (Innings 2 only) */}
        {match.target ? (
          <line
            x1={PAD_L}
            y1={yAt(0)}
            x2={xAt(maxLegal)}
            y2={yAt(match.target)}
            stroke="var(--color-brass)"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
        ) : null}

        {/* Area fade + Worm stroke */}
        <path d={areaPath} fill="url(#wormFade)" />
        <path d={linePath} fill="none" stroke="var(--color-accent)" strokeWidth="2.25" strokeLinejoin="round" />

        {/* Key event pins (Wicket, Six, Four) */}
        {points.map((p, idx) => {
          const isW = p.ball.isWicket;
          const is6 = p.ball.runsBatter === 6;
          const is4 = p.ball.runsBatter === 4;
          const isHover = hoverIdx === idx;
          if (!isW && !is6 && !is4 && !isHover && idx !== points.length - 1) return null;

          const color = isW
            ? 'var(--color-wicket)'
            : is6
              ? 'var(--color-brass)'
              : is4
                ? 'var(--color-four)'
                : 'var(--color-accent)';
          const r = isW || is6 ? 4.2 : isHover ? 4 : 3;

          return (
            <circle
              key={p.ball.seq}
              cx={p.x}
              cy={p.y}
              r={r}
              fill={color}
              stroke="var(--color-paper-2)"
              strokeWidth="1.5"
              style={{ cursor: onSelectBall ? 'pointer' : 'default' }}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              onClick={() => onSelectBall?.(p.ball.seq)}
            />
          );
        })}
      </svg>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, color: 'var(--color-muted)' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--color-wicket)' }} />
          Wicket
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--color-brass)' }} />
          Six
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--color-four)' }} />
          Four
        </span>
      </div>
    </div>
  );
}
