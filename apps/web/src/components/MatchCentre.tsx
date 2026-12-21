'use client';

import { useEffect, useState } from 'react';
import type { MatchSummary, PublicUser } from '@krikbuzz/shared';
import {
  BarChart3,
  Bell,
  BellOff,
  LogOut,
  MessageSquare,
  Moon,
  Radio,
  SlidersHorizontal,
  Sun,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '@/lib/api';
import { urlBase64ToUint8Array } from '@/lib/offline';
import { useMatchStream } from '@/hooks/useMatchStream';
import { ScoreboardHeader } from './ScoreboardHeader';
import { BallFeed } from './BallFeed';
import { ScorecardPanel } from './ScorecardPanel';
import { PredictionsPanel } from './PredictionsPanel';
import { FanChatPanel } from './FanChatPanel';
import { AskMatchPanel } from './AskMatchPanel';
import { AuthSheet } from './AuthSheet';
import { AdminDrawer } from './AdminDrawer';
import { PlayerDrawer, type SelectedPlayer } from './PlayerDrawer';

type ViewMode = 'live' | 'scorecard' | 'predict' | 'pressbox';
type CompanionTab = 'predict' | 'chat' | 'ask';

const NAV_ITEMS: ReadonlyArray<{ id: ViewMode; label: string }> = [
  { id: 'live', label: 'Live arena' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'predict', label: 'Predict' },
  { id: 'pressbox', label: 'Press box' },
];

const COMPANION_ITEMS: ReadonlyArray<{ id: CompanionTab; label: string }> = [
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask AI' },
];

function StumpsMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="2" height="13" rx="1" fill="currentColor" />
      <rect x="9" y="4" width="2" height="13" rx="1" fill="currentColor" />
      <rect x="14" y="4" width="2" height="13" rx="1" fill="currentColor" />
      <rect x="3.5" y="2.5" width="5.5" height="1.5" rx="0.75" fill="var(--color-accent)" />
      <rect x="11" y="2.5" width="5.5" height="1.5" rx="0.75" fill="var(--color-accent)" />
    </svg>
  );
}

export function MatchCentre() {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [view, setView] = useState<ViewMode>('live');
  const [companionTab, setCompanionTab] = useState<CompanionTab>('predict');
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<SelectedPlayer | null>(null);
  const [stageScrolledOut, setStageScrolledOut] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  const stream = useMatchStream(activeMatchId, soundEnabled);
  const latestBall =
    stream.balls.length > 0
      ? [...stream.balls].sort((a, b) => b.seq - a.seq)[0] ?? null
      : null;

  const navIndex = NAV_ITEMS.findIndex((i) => i.id === view);
  const compIndex = COMPANION_ITEMS.findIndex((i) => i.id === companionTab);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    const savedTheme = localStorage.getItem('krikbuzz-theme');
    if (savedTheme === 'dark' || savedTheme === 'light') {
      setTheme(savedTheme);
      document.documentElement.setAttribute('data-mode', savedTheme);
    }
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
    const el = document.getElementById('stadium-stage-anchor');
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setStageScrolledOut(!entry.isIntersecting);
      },
      { threshold: 0.15 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [stream.match?.id, stream.loading]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setView('pressbox');
        setTimeout(() => document.getElementById('ask-match-input')?.focus(), 50);
      } else if (e.key === 't' || e.key === 'T') {
        const next = document.documentElement.getAttribute('data-mode') === 'dark' ? 'light' : 'dark';
        setTheme(next);
        document.documentElement.setAttribute('data-mode', next);
        localStorage.setItem('krikbuzz-theme', next);
      } else if (e.key === 'm' || e.key === 'M') {
        setSoundEnabled((s) => !s);
      } else if (e.key === 'f' || e.key === 'F') {
        setCinemaMode((c) => !c);
      } else if (e.key === '1') {
        setView('live');
      } else if (e.key === '2') {
        setView('scorecard');
      } else if (e.key === '3') {
        setView('predict');
      } else if (e.key === '4') {
        setView('pressbox');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function jumpToBall(seq: number) {
    setView('live');
    setSelectedSeq(seq);
    setTimeout(() => {
      document.getElementById(`ball-seq-${seq}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    setTimeout(() => setSelectedSeq((cur) => (cur === seq ? null : cur)), 2400);
  }

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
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
    stream.pushToast('Signed out');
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

  const matchPills =
    matches.length > 0
      ? matches.map((m) => {
          const liveM = m.id === activeMatchId && stream.match ? stream.match : m;
          const score =
            liveM.scorecard.legalBalls > 0 || liveM.scorecard.runs > 0
              ? `${liveM.scorecard.battingTeam} ${liveM.scorecard.runs}/${liveM.scorecard.wickets}`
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
    <div className="arena-shell">
      <div className="arena-canvas">
        {/* Floating Header with Sliding Pill Nav Island */}
        <header className="floating-header">
          <button
            type="button"
            className={`brand-chip${stageScrolledOut && stream.match ? ' brand-chip--live' : ''}`}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            title={stageScrolledOut ? 'Jump to live scoreboard' : 'Krikbuzz Live'}
          >
            <span style={{ color: 'var(--color-ink)', display: 'inline-flex' }}>
              <StumpsMark />
            </span>
            {stageScrolledOut && stream.match ? (
              <span className="brand-live-score mono">
                {stream.match.scorecard.battingTeam}{' '}
                <strong>
                  {stream.match.scorecard.runs}/{stream.match.scorecard.wickets}
                </strong>{' '}
                <span className="brand-live-ov">({stream.match.scorecard.overs})</span>
              </span>
            ) : (
              <span className="brand-name">Krikbuzz</span>
            )}
          </button>

          <nav className="nav-island" aria-label="Workspace views">
            <span
              className="sliding-pill"
              aria-hidden="true"
              style={{ transform: `translateX(${Math.max(0, navIndex) * 100}%)` }}
            />
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`island-tab${view === item.id ? ' island-tab--active' : ''}`}
                aria-current={view === item.id ? 'page' : undefined}
                onClick={() => setView(item.id)}
              >
                <span>{item.label}</span>
                {item.id === 'pressbox' && stream.chat.length > 0 ? (
                  <span className="island-count">{stream.chat.length}</span>
                ) : null}
              </button>
            ))}
          </nav>

          <div className="header-dock">
            <button
              type="button"
              className={`dock-btn${soundEnabled ? ' dock-btn--active' : ''}`}
              onClick={() => setSoundEnabled((s) => !s)}
              aria-label={soundEnabled ? 'Mute sound cues' : 'Enable sound cues'}
              aria-pressed={soundEnabled}
              title="Toggle sound (M)"
            >
              {soundEnabled ? <Volume2 size={16} strokeWidth={1.5} /> : <VolumeX size={16} strokeWidth={1.5} />}
            </button>
            <button
              type="button"
              className={`dock-btn${pushSubscribed ? ' dock-btn--active' : ''}`}
              onClick={() => void handleEnablePush()}
              aria-label="Enable wicket alerts"
            >
              {pushSubscribed ? <Bell size={16} strokeWidth={1.5} /> : <BellOff size={16} strokeWidth={1.5} />}
            </button>
            <button
              type="button"
              className="dock-btn"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title="Toggle theme (T)"
            >
              {theme === 'light' ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />}
            </button>
            {user?.role === 'admin' ? (
              <button
                type="button"
                className="dock-btn"
                onClick={() => setAdminOpen(true)}
                aria-label="Open admin simulator"
                title="Admin controls"
              >
                <SlidersHorizontal size={16} strokeWidth={1.5} />
              </button>
            ) : null}
            {user ? (
              <button type="button" className="dock-cta" onClick={handleLogout} title={`Signed in as ${user.name}`}>
                <LogOut size={14} strokeWidth={1.5} />
                <span className="label-desktop">{user.name}</span>
              </button>
            ) : (
              <button type="button" className="dock-cta" onClick={() => setAuthOpen(true)}>
                <User size={14} strokeWidth={1.5} />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </header>

        {/* Match Selector Capsules */}
        <div className="match-pills" role="tablist" aria-label="Matches">
          {matchPills.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={activeMatchId === m.id}
              className={`match-pill${activeMatchId === m.id ? ' match-pill--active' : ''}`}
              onClick={() => setActiveMatchId(m.id)}
            >
              <span className={`status-dot${m.live ? ' status-dot--live' : ''}`} aria-hidden="true" />
              <span>{m.teams}</span>
              <span className="match-pill-score">{m.score}</span>
            </button>
          ))}
        </div>

        {/* Centerpiece: Live Floodlit Broadcast Arena */}
        <ScoreboardHeader
          match={stream.match}
          balls={stream.balls}
          latestBall={latestBall}
          loading={stream.loading}
          connection={stream.connection}
          lastSeq={stream.lastSeq}
          offlineSavedAt={stream.offlineSavedAt}
          cinemaMode={cinemaMode}
          onToggleCinema={() => setCinemaMode((c) => !c)}
          onSelectBall={jumpToBall}
        />

        {/* Dynamic Focused Views with Smooth Entry Transition */}
        <div key={view} className="view-enter">
          {view === 'live' ? (
            <div className="arena-split">
              <BallFeed
                balls={stream.balls}
                summaries={stream.summaries}
                matchCycle={stream.match?.matchCycle}
                loading={stream.loading}
                error={stream.error}
                selectedSeq={selectedSeq}
              />

              <aside className="sculpted-card sticky-companion" aria-label="Interactive companion">
                <div
                  className="pill-switch"
                  role="tablist"
                  aria-label="Companion tools"
                >
                  <span
                    className="switch-thumb"
                    aria-hidden="true"
                    style={{ transform: `translateX(${Math.max(0, compIndex) * 100}%)` }}
                  />
                  {COMPANION_ITEMS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      className={`pill-switch-btn${companionTab === tab.id ? ' pill-switch-btn--active' : ''}`}
                      aria-selected={companionTab === tab.id}
                      onClick={() => setCompanionTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div key={companionTab} className="view-enter">
                  {companionTab === 'predict' ? (
                    <PredictionsPanel
                      match={stream.match}
                      leaderboard={stream.leaderboard}
                      token={token}
                      onRequireAuth={() => setAuthOpen(true)}
                      embedded
                    />
                  ) : companionTab === 'chat' ? (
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
              </aside>
            </div>
          ) : view === 'scorecard' ? (
            <ScorecardPanel
              match={stream.match}
              balls={stream.balls}
              onSelectBall={jumpToBall}
              onSelectPlayer={setSelectedPlayer}
            />
          ) : view === 'predict' ? (
            <PredictionsPanel
              match={stream.match}
              leaderboard={stream.leaderboard}
              token={token}
              onRequireAuth={() => setAuthOpen(true)}
            />
          ) : (
            <div className="studio-grid">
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
              />
              <AskMatchPanel
                matchId={activeMatchId}
                token={token}
                onRequireAuth={() => setAuthOpen(true)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Mobile Floating Pill Dock with Sliding Active Thumb */}
      <nav className="mobile-dock" aria-label="Mobile navigation">
        <span
          className="mobile-dock-thumb"
          aria-hidden="true"
          style={{ transform: `translateX(${Math.max(0, navIndex) * 100}%)` }}
        />
        <button
          type="button"
          className="mobile-dock-btn"
          aria-current={view === 'live' ? 'page' : undefined}
          onClick={() => setView('live')}
        >
          <Radio size={17} strokeWidth={1.5} aria-hidden="true" />
          <span>Live</span>
        </button>
        <button
          type="button"
          className="mobile-dock-btn"
          aria-current={view === 'scorecard' ? 'page' : undefined}
          onClick={() => setView('scorecard')}
        >
          <BarChart3 size={17} strokeWidth={1.5} aria-hidden="true" />
          <span>Score</span>
        </button>
        <button
          type="button"
          className="mobile-dock-btn"
          aria-current={view === 'predict' ? 'page' : undefined}
          onClick={() => setView('predict')}
        >
          <Trophy size={17} strokeWidth={1.5} aria-hidden="true" />
          <span>Predict</span>
        </button>
        <button
          type="button"
          className="mobile-dock-btn"
          aria-current={view === 'pressbox' ? 'page' : undefined}
          onClick={() => setView('pressbox')}
        >
          <MessageSquare size={17} strokeWidth={1.5} aria-hidden="true" />
          <span>Studio</span>
        </button>
      </nav>

      {/* Toasts */}
      <div className="toast-region" role="status" aria-live="polite">
        {stream.toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>

      <AuthSheet open={authOpen} onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthSuccess} />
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
