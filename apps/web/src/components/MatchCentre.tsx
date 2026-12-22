'use client';

import { useEffect, useRef, useState } from 'react';
import type { MatchSummary, PredictionBucket, PublicUser } from '@krikbuzz/shared';
import { api, ApiError } from '@/lib/api';
import { urlBase64ToUint8Array } from '@/lib/offline';
import {
  speakCommentary,
  startStadiumAmbience,
  stopCommentary,
  stopStadiumAmbience,
  stopStadiumAudio,
} from '@/lib/sound';
import { isPiPSupported, openMiniScoreWindow, renderMiniScore } from '@/lib/pip';
import { useMatchStream } from '@/hooks/useMatchStream';
import { BroadcastStage } from './BroadcastStage';
import { BallFeed } from './BallFeed';
import { ScorecardPanel } from './ScorecardPanel';
import { PredictionsPanel } from './PredictionsPanel';
import { FanChatPanel } from './FanChatPanel';
import { AskMatchPanel } from './AskMatchPanel';
import { AuthSheet } from './AuthSheet';
import { AdminDrawer } from './AdminDrawer';
import { PlayerDrawer, type SelectedPlayer } from './PlayerDrawer';

type RailTab = 'feed' | 'scorecard' | 'predict' | 'wall' | 'ask';

const RAIL_TABS: ReadonlyArray<{ id: RailTab; label: string }> = [
  { id: 'feed', label: 'Feed' },
  { id: 'scorecard', label: 'Score' },
  { id: 'predict', label: 'Predict' },
  { id: 'wall', label: 'Wall' },
  { id: 'ask', label: 'Ask AI' },
];

export function MatchCentre() {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [railTab, setRailTab] = useState<RailTab>('feed');
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<SelectedPlayer | null>(null);
  const [cinemaMode, setCinemaMode] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [radioEnabled, setRadioEnabled] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const pipWinRef = useRef<Window | null>(null);

  const [lockedByOver, setLockedByOver] = useState<Record<string, PredictionBucket>>({});
  const [predictBusy, setPredictBusy] = useState(false);

  const stream = useMatchStream(activeMatchId, soundEnabled);
  const latestBall =
    stream.balls.length > 0
      ? [...stream.balls].sort((a, b) => b.seq - a.seq)[0] ?? null
      : null;

  const lastSpokenSeqRef = useRef<number | null>(null);
  const radioTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tabIndex = RAIL_TABS.findIndex((t) => t.id === railTab);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    setPipSupported(isPiPSupported());
    const savedTheme = localStorage.getItem('krikbuzz-theme');
    const resolved = savedTheme === 'light' ? 'light' : 'dark';
    setTheme(resolved);
    document.documentElement.setAttribute('data-mode', resolved);

    const savedToken = localStorage.getItem('krikbuzz-token');
    if (savedToken) {
      api
        .me(savedToken)
        .then((res) => {
          setToken(savedToken);
          setUser(res.user);
        })
        .catch(() => localStorage.removeItem('krikbuzz-token'));
    }
  }, []);

  // Live Browser Tab Title reflecting exact score & Wicket/Six/Four flashes
  useEffect(() => {
    if (!stream.match) return;
    const sc = stream.match.scorecard;
    const base = `${sc.battingTeam} ${sc.runs}/${sc.wickets} (${sc.overs}) — Krikbuzz Live`;
    if (latestBall?.isWicket) {
      document.title = `WICKET · ${sc.battingTeam} ${sc.runs}/${sc.wickets} — Krikbuzz Live`;
      const t = setTimeout(() => {
        document.title = base;
      }, 2800);
      return () => clearTimeout(t);
    }
    if (latestBall?.runsBatter === 6) {
      document.title = `SIX · ${sc.battingTeam} ${sc.runs}/${sc.wickets} — Krikbuzz Live`;
      const t = setTimeout(() => {
        document.title = base;
      }, 2400);
      return () => clearTimeout(t);
    }
    if (latestBall?.runsBatter === 4) {
      document.title = `FOUR · ${sc.battingTeam} ${sc.runs}/${sc.wickets} — Krikbuzz Live`;
      const t = setTimeout(() => {
        document.title = base;
      }, 2200);
      return () => clearTimeout(t);
    }
    document.title = base;
  }, [stream.match?.scorecard.runs, stream.match?.scorecard.wickets, stream.match?.scorecard.overs, latestBall?.seq]);

  // Keep Floating Document PiP Mini-Score updated in real time
  useEffect(() => {
    const win = pipWinRef.current;
    if (win && !win.closed) {
      renderMiniScore(win, stream.match, latestBall);
    }
  }, [stream.match, latestBall]);

  // Ambient stadium crowd audio preload synced with Sound toggle
  useEffect(() => {
    if (soundEnabled) {
      startStadiumAmbience();
    } else {
      stopStadiumAmbience();
    }
    return () => {
      stopStadiumAmbience();
    };
  }, [soundEnabled]);

  // Live Radio Commentary Voice (reads new balls aloud, waiting briefly for Gemini upgrade!)
  useEffect(() => {
    if (!radioEnabled) {
      stopCommentary();
      if (radioTimerRef.current) clearTimeout(radioTimerRef.current);
      return;
    }
    if (!latestBall || stream.connection !== 'live') return;
    if (lastSpokenSeqRef.current === null) {
      lastSpokenSeqRef.current = latestBall.seq;
      return;
    }
    if (latestBall.seq <= lastSpokenSeqRef.current) return;
    lastSpokenSeqRef.current = latestBall.seq;

    if (radioTimerRef.current) clearTimeout(radioTimerRef.current);
    const ballSeq = latestBall.seq;
    const fallbackText = latestBall.commentary ?? `${latestBall.striker}, ${latestBall.totalRuns} runs.`;
    // Wait briefly so Gemini's richer line arrives first when available
    const delay = latestBall.commentarySource === 'deterministic' ? 1200 : 120;
    radioTimerRef.current = setTimeout(() => {
      const fresh = stream.balls.find((b) => b.seq === ballSeq);
      speakCommentary(fresh?.commentary ?? fallbackText);
    }, delay);
  }, [radioEnabled, latestBall?.seq, latestBall?.commentarySource, stream.connection]);

  // Sync user's locked predictions for inline Theater-mode Over Call
  useEffect(() => {
    if (!token || !stream.match) {
      setLockedByOver({});
      return;
    }
    let active = true;
    api
      .getMyPredictions(activeMatchId, token)
      .then((res) => {
        if (!active) return;
        const next: Record<string, PredictionBucket> = {};
        for (const p of res.predictions) {
          next[`${stream.match?.matchCycle}-${p.innings}-${p.over}`] = p.bucket;
        }
        setLockedByOver(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [activeMatchId, stream.match?.matchCycle, stream.match?.currentInnings, token]);

  useEffect(() => {
    let active = true;
    const load = () =>
      api
        .listMatches()
        .then((res) => {
          if (active) setMatches(res.matches);
        })
        .catch(() => undefined);
    void load();
    const id = setInterval(load, 8000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [activeMatchId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setCinemaMode(false);
        setRailTab('ask');
        setTimeout(() => document.getElementById('ask-match-input')?.focus(), 60);
      } else if (e.key === 't' || e.key === 'T') {
        const next = document.documentElement.getAttribute('data-mode') === 'light' ? 'dark' : 'light';
        setTheme(next);
        document.documentElement.setAttribute('data-mode', next);
        localStorage.setItem('krikbuzz-theme', next);
      } else if (e.key === 'm' || e.key === 'M') {
        setSoundEnabled((s) => !s);
      } else if (e.key === 'r' || e.key === 'R') {
        setRadioEnabled((r) => !r);
      } else if (e.key === 'f' || e.key === 'F') {
        setCinemaMode((c) => !c);
      } else if (e.key === '1') {
        setCinemaMode(false);
        setRailTab('feed');
      } else if (e.key === '2') {
        setCinemaMode(false);
        setRailTab('scorecard');
      } else if (e.key === '3') {
        setCinemaMode(false);
        setRailTab('predict');
      } else if (e.key === '4') {
        setCinemaMode(false);
        setRailTab('wall');
      } else if (e.key === '5') {
        setCinemaMode(false);
        setRailTab('ask');
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setShortcutsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function jumpToBall(seq: number) {
    setCinemaMode(false);
    setRailTab('feed');
    setSelectedSeq(seq);
    setTimeout(() => {
      document.getElementById(`ball-seq-${seq}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    setTimeout(() => setSelectedSeq((cur) => (cur === seq ? null : cur)), 2400);
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-mode', next);
    localStorage.setItem('krikbuzz-theme', next);
  }

  function handleAuthSuccess(nextToken: string, nextUser: PublicUser) {
    setToken(nextToken);
    setUser(nextUser);
    localStorage.setItem('krikbuzz-token', nextToken);
    stream.pushToast(`Signed in as ${nextUser.name}`);
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    localStorage.removeItem('krikbuzz-token');
    setAdminOpen(false);
    setLockedByOver({});
    stream.pushToast('Signed out');
  }

  async function handleQuickPredict(innings: 1 | 2, over: number, bucket: PredictionBucket) {
    if (!token) {
      setAuthOpen(true);
      return;
    }
    if (!stream.match || predictBusy) return;
    setPredictBusy(true);
    try {
      await api.placePrediction(activeMatchId, { innings, over, bucket }, token);
      const key = `${stream.match.matchCycle}-${innings}-${over}`;
      setLockedByOver((prev) => ({ ...prev, [key]: bucket }));
      stream.pushToast(`Over ${over} locked: ${bucket}`);
    } catch (err) {
      stream.pushToast(err instanceof ApiError ? err.message : 'Could not lock prediction.');
    } finally {
      setPredictBusy(false);
    }
  }

  async function handleTogglePiP() {
    if (pipWinRef.current && !pipWinRef.current.closed) {
      pipWinRef.current.close();
      pipWinRef.current = null;
      setPipActive(false);
      return;
    }
    try {
      const win = await openMiniScoreWindow(() => {
        pipWinRef.current = null;
        setPipActive(false);
      });
      if (win) {
        pipWinRef.current = win;
        setPipActive(true);
        renderMiniScore(win, stream.match, latestBall);
      }
    } catch {
      stream.pushToast('Could not open floating mini score');
    }
  }

  async function handleShareScore() {
    if (!stream.match) return;
    const sc = stream.match.scorecard;
    const active = sc.batters.filter((b) => !b.isOut).slice(-1)[0];
    const tail =
      stream.match.resultText ??
      (stream.match.target !== null
        ? `Need ${Math.max(0, stream.match.target - sc.runs)} from ${Math.max(0, stream.match.oversPerInnings * 6 - sc.legalBalls)} balls`
        : `RR ${sc.runRate.toFixed(2)}`);
    const text = `${sc.battingTeam} ${sc.runs}/${sc.wickets} (${sc.overs}) vs ${sc.bowlingTeam}${active ? ` · ${active.name}* ${active.runs}(${active.balls})` : ''} · ${tail} | Krikbuzz Live`;
    try {
      await navigator.clipboard.writeText(text);
      stream.pushToast('Score copied to clipboard');
    } catch {
      stream.pushToast('Could not copy score');
    }
  }

  async function handleEnablePush() {
    if (!token) {
      setAuthOpen(true);
      return;
    }
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      stream.pushToast('Push notifications are not supported in this browser.');
      return;
    }
    try {
      const vapid = await api.getVapidPublicKey();
      if (!vapid.enabled || !vapid.publicKey) {
        stream.pushToast('Server VAPID keys are not configured yet.');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        stream.pushToast('Notification permission declined.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const appKey = urlBase64ToUint8Array(vapid.publicKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appKey.buffer as ArrayBuffer,
      });
      await api.subscribePush(activeMatchId, sub.toJSON(), token);
      setPushSubscribed(true);
      stream.pushToast('Wicket alerts enabled.');
    } catch {
      stream.pushToast('Could not enable wicket alerts.');
    }
  }

  const sc = stream.match?.scorecard;
  const completedOvers = sc ? Math.floor(sc.legalBalls / 6) : 0;
  const nextOpenOver = sc && sc.currentOverStarted ? completedOvers + 2 : completedOvers + 1;
  const lockedNextBucket =
    stream.match
      ? lockedByOver[`${stream.match.matchCycle}-${stream.match.currentInnings}-${nextOpenOver}`] ?? null
      : null;

  const matchPills =
    matches.length > 0
      ? matches.map((m) => {
          const liveM = m.id === activeMatchId && stream.match ? stream.match : m;
          const score =
            liveM.scorecard.legalBalls > 0 || liveM.scorecard.runs > 0
              ? `${liveM.scorecard.runs}/${liveM.scorecard.wickets}`
              : liveM.status === 'completed'
                ? 'Final'
                : 'Ready';
          return {
            id: m.id,
            teams: `${m.teamA} v ${m.teamB}`,
            score,
            live: liveM.status === 'live' || liveM.status === 'innings_break',
          };
        })
      : [{ id: 'demo', teams: 'IND v AUS', score: 'Live', live: true }];

  return (
    <div className={`command-shell${cinemaMode ? ' command-shell--theater' : ''}`}>
      <BroadcastStage
        matches={matchPills}
        activeMatchId={activeMatchId}
        onSelectMatch={(id) => {
          lastSpokenSeqRef.current = null;
          stopStadiumAudio();
          stopCommentary();
          setActiveMatchId(id);
        }}
        match={stream.match}
        balls={stream.balls}
        latestBall={latestBall}
        loading={stream.loading}
        connection={stream.connection}
        lastSeq={stream.lastSeq}
        offlineSavedAt={stream.offlineSavedAt}
        theme={theme}
        soundEnabled={soundEnabled}
        radioEnabled={radioEnabled}
        pushSubscribed={pushSubscribed}
        cinemaMode={cinemaMode}
        pipSupported={pipSupported}
        pipActive={pipActive}
        user={user}
        lockedNextBucket={lockedNextBucket}
        predictBusy={predictBusy}
        onToggleTheme={toggleTheme}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onToggleRadio={() => {
          setRadioEnabled((r) => {
            const next = !r;
            stream.pushToast(next ? 'Live radio commentary on' : 'Live radio commentary off');
            return next;
          });
        }}
        onEnablePush={() => void handleEnablePush()}
        onToggleCinema={() => setCinemaMode((c) => !c)}
        onTogglePiP={() => void handleTogglePiP()}
        onOpenAdmin={() => setAdminOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        onShareScore={() => void handleShareScore()}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onSelectBall={jumpToBall}
        onQuickPredict={(inn, ov, b) => void handleQuickPredict(inn, ov, b)}
      />

      <aside className="pressbox-rail" aria-label="Press box panel">
        <nav className="rail-tabs" role="tablist" aria-label="Press box sections">
          <span
            className="rail-indicator"
            aria-hidden="true"
            style={{ transform: `translateX(${Math.max(0, tabIndex) * 100}%)` }}
          />
          {RAIL_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={railTab === tab.id}
              className={`rail-tab${railTab === tab.id ? ' rail-tab--active' : ''}`}
              onClick={() => setRailTab(tab.id)}
            >
              <span>{tab.label}</span>
              {tab.id === 'wall' && stream.chat.length > 0 ? (
                <span className="rail-count mono">{stream.chat.length}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div
          className={
            railTab === 'wall' || railTab === 'ask'
              ? 'pressbox-scroll pressbox-scroll--docked'
              : 'pressbox-scroll'
          }
        >
          <div
            key={railTab}
            className={
              railTab === 'wall' || railTab === 'ask'
                ? 'pressbox-body pressbox-body--docked view-enter'
                : 'pressbox-body view-enter'
            }
          >
            {railTab === 'feed' ? (
              <BallFeed
                balls={stream.balls}
                summaries={stream.summaries}
                matchCycle={stream.match?.matchCycle}
                loading={stream.loading}
                error={stream.error}
                selectedSeq={selectedSeq}
              />
            ) : railTab === 'scorecard' ? (
              <ScorecardPanel
                match={stream.match}
                balls={stream.balls}
                onSelectBall={jumpToBall}
                onSelectPlayer={setSelectedPlayer}
              />
            ) : railTab === 'predict' ? (
              <PredictionsPanel
                match={stream.match}
                leaderboard={stream.leaderboard}
                token={token}
                onRequireAuth={() => setAuthOpen(true)}
                embedded
              />
            ) : railTab === 'wall' ? (
              <FanChatPanel
                matchId={activeMatchId}
                messages={stream.chat}
                balls={stream.balls}
                token={token}
                onRequireAuth={() => setAuthOpen(true)}
                onMessageSent={(msg) =>
                  stream.setChat((prev) =>
                    prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-49), msg],
                  )
                }
                embedded
              />
            ) : (
              <AskMatchPanel
                matchId={activeMatchId}
                token={token}
                onRequireAuth={() => setAuthOpen(true)}
                embedded
              />
            )}
          </div>
        </div>
      </aside>

      <div className="toast-region" role="status" aria-live="polite">
        {stream.toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>

      <AuthSheet open={authOpen} onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthSuccess} />
      {shortcutsOpen ? (
        <div
          className="backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShortcutsOpen(false);
          }}
        >
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
            <div className="card-head">
              <h2 className="ledger-title">Keyboard shortcuts</h2>
              <button type="button" className="btn btn-sm" onClick={() => setShortcutsOpen(false)}>
                Esc
              </button>
            </div>
            <ul className="row-list">
              {[
                ['1 – 5', 'Switch Press Box tabs (Feed, Score, Predict, Wall, Ask AI)'],
                ['F', 'Toggle Full-Screen Theater mode'],
                ['M', 'Toggle stadium foley & cheering'],
                ['R', 'Toggle live radio commentary voice'],
                ['T', 'Toggle Dark / Daylight Press Box'],
                ['/', 'Jump straight to Ask AI'],
                ['J / K', 'Step through commentary balls'],
                ['?', 'Open or close this cheatsheet'],
              ].map(([key, desc]) => (
                <li key={key} className="row-item">
                  <span style={{ fontSize: 13, color: 'var(--color-ink-2)' }}>{desc}</span>
                  <kbd className="keycap mono">{key}</kbd>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      <PlayerDrawer
        player={selectedPlayer}
        match={stream.match}
        balls={stream.balls}
        onClose={() => setSelectedPlayer(null)}
        onSelectBall={jumpToBall}
      />
      {user?.role === 'admin' && token ? (
        <AdminDrawer open={adminOpen} matchId={activeMatchId} token={token} onClose={() => setAdminOpen(false)} />
      ) : null}
    </div>
  );
}
