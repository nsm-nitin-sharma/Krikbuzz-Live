'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

/** Measures active tab button inside a container for buttery Apple-style sliding pill motion. */
function useSlidingPill<T extends string>(activeKey: T) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [style, setStyle] = useState<{ transform: string; opacity: number }>({
    transform: 'translateX(4px) scaleX(1)',
    opacity: 0,
  });

  useLayoutEffect(() => {
    const measure = () => {
      const btn = itemRefs.current[activeKey];
      if (!btn) return;
      const scale = btn.offsetWidth / 100;
      setStyle({
        transform: `translateX(${btn.offsetLeft}px) scaleX(${scale})`,
        opacity: 1,
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeKey]);

  return { containerRef, itemRefs, style };
}

export function MatchCentre() {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [view, setView] = useState<ViewMode>('live');
  const [companionTab, setCompanionTab] = useState<CompanionTab>('predict');
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);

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

  const navPill = useSlidingPill(view);
  const compPill = useSlidingPill(companionTab);

  // Re-measure Press box pill if chat count badge changes width
  useEffect(() => {
    const btn = navPill.itemRefs.current[view];
    if (btn) {
      // slight tick for DOM width update
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream.chat.length]);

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
          <div className="brand-chip">
            <span style={{ color: 'var(--color-ink)', display: 'inline-flex' }}>
              <StumpsMark />
            </span>
            <span className="brand-name">Krikbuzz</span>
          </div>

          <nav
            ref={navPill.containerRef}
            className="nav-island"
            aria-label="Workspace views"
          >
            <span
              className="sliding-pill"
              aria-hidden="true"
              style={navPill.style}
            />
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                ref={(el) => {
                  navPill.itemRefs.current[item.id] = el;
                }}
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

        {/* Centerpiece: Cinema Twilight Stadium Stage */}
        <ScoreboardHeader
          match={stream.match}
          balls={stream.balls}
          latestBall={latestBall}
          loading={stream.loading}
          connection={stream.connection}
          lastSeq={stream.lastSeq}
          offlineSavedAt={stream.offlineSavedAt}
          onSelectBall={jumpToBall}
        />

        {/* Dynamic Focused Views with Smooth Entry Transition */}
        <div key={view} className="view-enter">
          {view === 'live' ? (
            <div className="arena-split">
              <BallFeed
                balls={stream.balls}
                summaries={stream.summaries}
                loading={stream.loading}
                error={stream.error}
                selectedSeq={selectedSeq}
              />

              <aside className="sculpted-card sticky-companion" aria-label="Interactive companion">
                <div
                  ref={compPill.containerRef}
                  className="pill-switch"
                  role="tablist"
                  aria-label="Companion tools"
                >
                  <span
                    className="sliding-pill sliding-pill--light"
                    aria-hidden="true"
                    style={compPill.style}
                  />
                  {COMPANION_ITEMS.map((tab) => (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        compPill.itemRefs.current[tab.id] = el;
                      }}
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
            <ScorecardPanel match={stream.match} balls={stream.balls} onSelectBall={jumpToBall} />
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

      {/* Mobile Floating Pill Dock */}
      <nav className="mobile-dock" aria-label="Mobile navigation">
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
      {user?.role === 'admin' && token ? (
        <AdminDrawer open={adminOpen} matchId={activeMatchId} token={token} onClose={() => setAdminOpen(false)} />
      ) : null}
    </div>
  );
}
