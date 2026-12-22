import type { BallEvent, MatchSummary } from '@krikbuzz/shared';
import { toRibbonBall } from '@krikbuzz/shared';

interface DocPiP {
  requestWindow(opts?: { width?: number; height?: number }): Promise<Window>;
}

export function isPiPSupported(): boolean {
  return typeof window !== 'undefined' && 'documentPictureInPicture' in window;
}

export async function openMiniScoreWindow(onClose: () => void): Promise<Window | null> {
  if (!isPiPSupported()) return null;
  const pipApi = (window as unknown as { documentPictureInPicture: DocPiP }).documentPictureInPicture;
  const win = await pipApi.requestWindow({ width: 304, height: 132 });

  const doc = win.document;
  doc.title = 'Krikbuzz Live';
  doc.body.style.margin = '0';
  doc.body.style.background = '#091812';
  doc.body.style.color = '#f5f6f3';
  doc.body.style.fontFamily = 'system-ui, -apple-system, sans-serif';
  doc.body.style.display = 'flex';
  doc.body.style.flexDirection = 'column';
  doc.body.style.justifyContent = 'space-between';
  doc.body.style.padding = '12px 14px';
  doc.body.style.boxSizing = 'border-box';
  doc.body.style.height = '100vh';

  win.addEventListener('pagehide', onClose, { once: true });
  return win;
}

export function renderMiniScore(
  win: Window,
  match: MatchSummary | null,
  latestBall: BallEvent | null,
): void {
  if (win.closed || !match) return;
  const sc = match.scorecard;
  const doc = win.document;
  const active = sc.batters.filter((b) => !b.isOut).slice(-1)[0];
  const tok = latestBall ? toRibbonBall(latestBall) : null;
  const bg = latestBall?.isWicket
    ? '#4a1010'
    : latestBall?.runsBatter === 6
      ? '#4c3608'
      : latestBall?.runsBatter === 4
        ? '#0a334e'
        : '#091812';
  doc.body.style.background = bg;
  doc.body.style.transition = 'background-color 240ms ease';

  const statusLine = match.resultText
    ? match.resultText
    : match.target !== null
      ? `Need ${Math.max(0, match.target - sc.runs)} from ${Math.max(0, match.oversPerInnings * 6 - sc.legalBalls)}b`
      : `RR ${sc.runRate.toFixed(2)}`;

  const lastLine = latestBall && tok
    ? `${latestBall.over - 1}.${latestBall.ballInOver}  ${tok.label}  ·  ${latestBall.bowler} to ${latestBall.striker}`
    : 'Waiting for delivery';

  doc.body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
      <span style="font-size:12px;font-weight:600;opacity:0.78;letter-spacing:0.04em;">${sc.battingTeam} vs ${sc.bowlingTeam}</span>
      <span style="font-size:11px;font-family:ui-monospace,monospace;opacity:0.75;">${statusLine}</span>
    </div>
    <div style="display:flex;align-items:baseline;gap:10px;margin:2px 0;">
      <span style="font-size:36px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums;">${sc.runs}/${sc.wickets}</span>
      <span style="font-size:15px;opacity:0.78;font-family:ui-monospace,monospace;">(${sc.overs})</span>
      ${active ? `<span style="margin-left:auto;font-size:12px;opacity:0.9;">${active.name}* ${active.runs}(${active.balls})</span>` : ''}
    </div>
    <div style="font-size:11px;opacity:0.82;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-top:1px solid rgba(255,255,255,0.14);padding-top:6px;">
      ${lastLine}
    </div>
  `;
}
