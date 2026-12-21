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

type MobileTab = 'feed' | 'score' | 'predict' | 'social';
type PressTab = 'predict' | 'chat' | 'ask';

function StumpsMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="2" height="13" rx="0.5" fill="currentColor" />
      <rect x="9" y="4" width="2" height="13" rx="0.5" fill="currentColor" />
      <rect x="14" y="4" width="2" height="13" rx="0.5" fill="currentColor" />
      <rect x="3.5" y="2.5" width="5.5" height="1.5" rx="0.5" fill="var(--color-brass-bright)" />
      <rect x="11" y="2.5" width="5.5" height="1.5" rx="0.5" fill="var(--color-brass-bright)" />
    </svg>
  );
}

export function MatchCentre() {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [pressTab, setPressTab] = useState<PressTab>('predict');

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
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (typing) return;

      if (e.key === '/') {
        e.preventDefault();
        setPressTab('ask');
        setMobileTab('social');
        setTimeout(() => document.getElementById('ask-match-input')?.focus(), 40);
      } else if (e.key === 't' || e.key === 'T') {
        const next =
          document.documentElement.getAttribute('data-mode') === 'dark' ? 'light' : 'dark';
        setTheme(next);
        document.documentElement.setAttribute('data-mode', next);
        localStorage.setItem('krikbuzz-theme', next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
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
      stream.pushToast('Wicket alerts enabled for this match.');
    } catch {
      stream.pushToast('Could not enable wicket alerts.');
    }
  }

  const tickerItems =
    matches.length > 0
      ? matches.map((m) => {
          const liveMatch = m.id === activeMatchId && stream.match ? stream.match : m;
          const score =
            liveMatch.scorecard.legalBalls > 0 || liveMatch.scorecard.runs > 0
              ? `${liveMatch.scorecard.battingTeam} ${liveMatch.scorecard.runs}/${liveMatch.scorecard.wickets} (${liveMatch.scorecard.overs})`
              : liveMatch.status === 'completed'
                ? 'Final'
                : 'Sandbox';
          return {
            id: m.id,
            teams: `${m.teamA} v ${m.teamB}`,
            score,
            live: liveMatch.status === 'live' || liveMatch.status === 'innings_break',
          };
        })
      : [{ id: 'demo', teams: 'IND v AUS', score: 'Live', live: true }];

  return (
    <div className="app-shell">
      {/* Razor Editorial Masthead */}
      <header className="masthead">
        <div className="masthead-inner">
          <div className="brand">
            <span style={{ color: 'var(--color-accent)', display: 'inline-flex' }}>
              <StumpsMark />
            </span>
            <span className="brand-word">Krikbuzz Live</span>
            <span className="brand-edition">Live broadcast desk</span>
          </div>

          <div className="masthead-actions">
            <button
              type="button"
              className={`btn-icon${soundEnabled ? ' btn-icon--active' : ''}`}
              onClick={() => setSoundEnabled((s) => !s)}
              aria-label={soundEnabled ? 'Mute sound cues' : 'Enable sound cues'}
              aria-pressed={soundEnabled}
              title={soundEnabled ? 'Sound cues on' : 'Sound cues off'}
            >
              {soundEnabled ? (
                <Volume2 size={17} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <VolumeX size={17} strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className={`btn-icon${pushSubscribed ? ' btn-icon--active' : ''}`}
              onClick={() => void handleEnablePush()}
              aria-label="Enable wicket push notifications"
              title={pushSubscribed ? 'Wicket alerts active' : 'Enable wicket alerts'}
            >
              {pushSubscribed ? (
                <Bell size={17} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <BellOff size={17} strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className="btn-icon"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={theme === 'light' ? 'Night floodlights (T)' : 'Daylight ledger (T)'}
            >
              {theme === 'light' ? (
                <Moon size={17} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Sun size={17} strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>

            {user?.role === 'admin' ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAdminOpen(true)}
                aria-label="Open admin simulator controls"
              >
                <SlidersHorizontal size={14} strokeWidth={1.5} aria-hidden="true" />
                <span className="label-desktop">Admin</span>
              </button>
            ) : null}

            {user ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleLogout}
                title={`Signed in as ${user.name} (${user.role})`}
              >
                <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
                <span className="label-desktop">{user.name}</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setAuthOpen(true)}
              >
                <User size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Broadcast Match Ticker */}
      <nav className="ticker-bar" aria-label="Matches">
        <div className="ticker-inner">
          {tickerItems.map((m) => (
            <button
              key={m.id}
              type="button"
              className="ticker-item"
              aria-selected={activeMatchId === m.id}
              onClick={() => setActiveMatchId(m.id)}
            >
              <span className={`live-dot${m.live ? '' : ' live-dot--idle'}`} aria-hidden="true" />
              <span className="ticker-teams">{m.teams}</span>
              <span className="ticker-score">{m.score}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Cinematic Twilight Stadium Scoreboard Stage */}
      <ScoreboardHeader
        match={stream.match}
        latestBall={latestBall}
        loading={stream.loading}
        connection={stream.connection}
        lastSeq={stream.lastSeq}
        offlineSavedAt={stream.offlineSavedAt}
      />

      {/* 3-Column Live Broadcast Desk (All 3 zones visible at once on wide desktop!) */}
      <main className="broadcast-desk">
        {/* Pane 1: Live Ball-by-Ball Commentary */}
        <section className={`desk-col ${mobileTab === 'feed' ? 'desk-mobile-show' : 'desk-mobile-hide'}`}>
          <BallFeed
            balls={stream.balls}
            summaries={stream.summaries}
            loading={stream.loading}
            error={stream.error}
          />
        </section>

        {/* Pane 2: Live Momentum Worm / Overs Chart + Full Scorecard */}
        <section className={`desk-col desk-col--center ${mobileTab === 'score' ? 'desk-mobile-show' : 'desk-mobile-hide'}`}>
          <ScorecardPanel match={stream.match} balls={stream.balls} />
        </section>

        {/* Pane 3: Interactive Press Box (Segmented: Predict | Chat | Ask AI) */}
        <aside
          className={`desk-col desk-col--rail ${mobileTab === 'predict' || mobileTab === 'social' ? 'desk-mobile-show' : 'desk-mobile-hide'}`}
          aria-label="Press box"
        >
          <div className="segmented-bar" role="tablist" aria-label="Press box tools">
            <button
              type="button"
              role="tab"
              className={`seg-tab${pressTab === 'predict' ? ' seg-tab--active' : ''}`}
              aria-selected={pressTab === 'predict'}
              onClick={() => {
                setPressTab('predict');
                setMobileTab('predict');
              }}
            >
              Predict
            </button>
            <button
              type="button"
              role="tab"
              className={`seg-tab${pressTab === 'chat' ? ' seg-tab--active' : ''}`}
              aria-selected={pressTab === 'chat'}
              onClick={() => {
                setPressTab('chat');
                setMobileTab('social');
              }}
            >
              Chat
              {stream.chat.length > 0 ? (
                <span className="seg-count">{stream.chat.length}</span>
              ) : null}
            </button>
            <button
              type="button"
              role="tab"
              className={`seg-tab${pressTab === 'ask' ? ' seg-tab--active' : ''}`}
              aria-selected={pressTab === 'ask'}
              onClick={() => {
                setPressTab('ask');
                setMobileTab('social');
              }}
            >
              Ask AI
            </button>
          </div>

          <div style={{ display: pressTab === 'predict' ? 'block' : 'none' }}>
            <PredictionsPanel
              match={stream.match}
              leaderboard={stream.leaderboard}
              token={token}
              onRequireAuth={() => setAuthOpen(true)}
            />
          </div>

          <div style={{ display: pressTab === 'chat' ? 'block' : 'none' }}>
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
          </div>

          <div style={{ display: pressTab === 'ask' ? 'block' : 'none' }}>
            <AskMatchPanel
              matchId={activeMatchId}
              token={token}
              onRequireAuth={() => setAuthOpen(true)}
            />
          </div>
        </aside>
      </main>

      {/* Mobile Sticky Bottom Nav */}
      <nav className="mobile-nav" aria-label="Section navigation">
        <button
          type="button"
          className="mobile-nav-btn"
          aria-current={mobileTab === 'feed' ? 'page' : undefined}
          onClick={() => setMobileTab('feed')}
        >
          <Radio size={18} strokeWidth={1.5} aria-hidden="true" />
          <span>Live</span>
        </button>
        <button
          type="button"
          className="mobile-nav-btn"
          aria-current={mobileTab === 'score' ? 'page' : undefined}
          onClick={() => setMobileTab('score')}
        >
          <BarChart3 size={18} strokeWidth={1.5} aria-hidden="true" />
          <span>Score</span>
        </button>
        <button
          type="button"
          className="mobile-nav-btn"
          aria-current={mobileTab === 'predict' ? 'page' : undefined}
          onClick={() => {
            setPressTab('predict');
            setMobileTab('predict');
          }}
        >
          <Trophy size={18} strokeWidth={1.5} aria-hidden="true" />
          <span>Predict</span>
        </button>
        <button
          type="button"
          className="mobile-nav-btn"
          aria-current={mobileTab === 'social' ? 'page' : undefined}
          onClick={() => {
            if (pressTab === 'predict') setPressTab('chat');
            setMobileTab('social');
          }}
        >
          <MessageSquare size={18} strokeWidth={1.5} aria-hidden="true" />
          <span>Chat & AI</span>
        </button>
      </nav>

      {/* Live Region Toasts */}
      <div className="toast-region" role="status" aria-live="polite">
        {stream.toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>

      <AuthSheet
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthSuccess}
      />

      {user?.role === 'admin' && token ? (
        <AdminDrawer
          open={adminOpen}
          matchId={activeMatchId}
          token={token}
          onClose={() => setAdminOpen(false)}
        />
      ) : null}
    </div>
  );
}
