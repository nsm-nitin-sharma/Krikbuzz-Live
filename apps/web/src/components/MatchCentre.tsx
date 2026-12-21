'use client';

import { useEffect, useState } from 'react';
import type { MatchSummary, PublicUser } from '@krikbuzz/shared';
import {
  Activity,
  BarChart3,
  Bell,
  BellOff,
  LogOut,
  MessageSquare,
  Moon,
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

export function MatchCentre() {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [desktopLeftTab, setDesktopLeftTab] = useState<'feed' | 'score'>('feed');

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  const stream = useMatchStream(activeMatchId, soundEnabled);

  // Register Service Worker for offline PWA scorecard + Web Push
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
        .catch(() => {
          localStorage.removeItem('krikbuzz-token');
        });
    }
  }, []);

  // Load match switcher list
  useEffect(() => {
    api
      .listMatches()
      .then((res) => setMatches(res.matches))
      .catch(() => undefined);
  }, [activeMatchId]);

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

  const displayedMatches: Array<{ id: string; label: string; live: boolean }> =
    matches.length > 0
      ? matches.map((m) => ({
          id: m.id,
          label: `${m.teamA} vs ${m.teamB}`,
          live: m.status === 'live' || m.status === 'innings_break',
        }))
      : [{ id: 'demo', label: 'IND vs AUS', live: true }];

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <Activity size={14} strokeWidth={2} />
            </span>
            <span>Krikbuzz Live</span>
          </div>

          <div className="top-actions">
            <button
              type="button"
              className="btn-icon"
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
              className="btn-icon"
              onClick={() => void handleEnablePush()}
              aria-label="Enable wicket push notifications"
              title={pushSubscribed ? 'Wicket alerts active' : 'Enable wicket alerts'}
            >
              {pushSubscribed ? (
                <Bell size={17} strokeWidth={1.5} style={{ color: 'var(--color-accent)' }} aria-hidden="true" />
              ) : (
                <BellOff size={17} strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className="btn-icon"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={theme === 'light' ? 'Floodlit dark mode' : 'Daylight light mode'}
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
                <SlidersHorizontal size={15} strokeWidth={1.5} aria-hidden="true" />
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
                <LogOut size={15} strokeWidth={1.5} aria-hidden="true" />
                <span className="label-desktop">{user.name}</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setAuthOpen(true)}
              >
                <User size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="container">
        {/* Match Switcher */}
        <nav className="match-strip" aria-label="Matches">
          {displayedMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              className="match-tab"
              aria-selected={activeMatchId === m.id}
              onClick={() => setActiveMatchId(m.id)}
            >
              <span
                className={`status-dot${m.live ? ' status-dot--live' : ''}`}
                aria-hidden="true"
              />
              <span>{m.label}</span>
            </button>
          ))}
        </nav>

        {/* Hero Scoreboard + Signature Live Over Ribbon */}
        <ScoreboardHeader
          match={stream.match}
          loading={stream.loading}
          connection={stream.connection}
          lastSeq={stream.lastSeq}
          offlineSavedAt={stream.offlineSavedAt}
        />

        {/* Workspace Grid */}
        <div className="workspace-grid">
          {/* Primary Column (60% desktop): Ball Feed / Scorecard + Ask the Match */}
          <div className="col-stack">
            <div className="sub-tabs desktop-only" role="tablist" aria-label="Primary view">
              <button
                type="button"
                role="tab"
                className="sub-tab"
                aria-selected={desktopLeftTab === 'feed'}
                onClick={() => setDesktopLeftTab('feed')}
              >
                Ball by ball
              </button>
              <button
                type="button"
                role="tab"
                className="sub-tab"
                aria-selected={desktopLeftTab === 'score'}
                onClick={() => setDesktopLeftTab('score')}
              >
                Scorecard
              </button>
            </div>

            <div
              className={`${mobileTab === 'feed' ? 'pane-feed-on-mobile' : 'pane-feed-off-mobile'} ${desktopLeftTab === 'feed' ? 'pane-desk-show' : 'pane-desk-hide'}`}
            >
              <BallFeed
                balls={stream.balls}
                summaries={stream.summaries}
                loading={stream.loading}
                error={stream.error}
              />
            </div>

            <div
              className={`${mobileTab === 'score' ? 'pane-score-on-mobile' : 'pane-score-off-mobile'} ${desktopLeftTab === 'score' ? 'pane-desk-show' : 'pane-desk-hide'}`}
            >
              <ScorecardPanel match={stream.match} />
            </div>

            <div className={mobileTab === 'social' ? '' : 'mobile-hidden'}>
              <AskMatchPanel
                matchId={activeMatchId}
                token={token}
                onRequireAuth={() => setAuthOpen(true)}
              />
            </div>
          </div>

          {/* Secondary Column (40% desktop): Predictions + Leaderboard + Fan Chat */}
          <div className="col-stack">
            <div className={mobileTab === 'predict' ? '' : 'mobile-hidden'}>
              <PredictionsPanel
                match={stream.match}
                leaderboard={stream.leaderboard}
                token={token}
                onRequireAuth={() => setAuthOpen(true)}
              />
            </div>

            <div className={mobileTab === 'social' ? '' : 'mobile-hidden'}>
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
          </div>
        </div>
      </main>

      {/* Mobile Sticky Bottom Nav */}
      <nav className="mobile-nav" aria-label="Section navigation">
        <button
          type="button"
          className="mobile-nav-btn"
          aria-current={mobileTab === 'feed' ? 'page' : undefined}
          onClick={() => setMobileTab('feed')}
        >
          <Activity size={18} strokeWidth={1.5} aria-hidden="true" />
          <span>Feed</span>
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
          onClick={() => setMobileTab('predict')}
        >
          <Trophy size={18} strokeWidth={1.5} aria-hidden="true" />
          <span>Predict</span>
        </button>
        <button
          type="button"
          className="mobile-nav-btn"
          aria-current={mobileTab === 'social' ? 'page' : undefined}
          onClick={() => setMobileTab('social')}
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
