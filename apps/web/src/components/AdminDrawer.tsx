'use client';

import { useState } from 'react';
import type { ExtraType, WicketType } from '@krikbuzz/shared';
import { Play, Pause, RotateCcw, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

interface AdminDrawerProps {
  open: boolean;
  matchId: string;
  token: string;
  onClose: () => void;
}

export function AdminDrawer({ open, matchId, token, onClose }: AdminDrawerProps) {
  const [intervalMs, setIntervalMs] = useState(2500);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  if (!open) return null;

  async function run(
    action: 'start' | 'pause' | 'step' | 'reset' | 'set_speed',
    customBall?: {
      runsBatter?: number;
      extraType?: ExtraType;
      runsExtras?: number;
      isWicket?: boolean;
      wicketType?: WicketType;
    },
  ) {
    setBusy(true);
    setStatus(null);
    try {
      const res = await api.simulate(
        matchId,
        { action, intervalMs, ...(customBall ? { customBall } : {}) },
        token,
      );
      setStatus(`Action "${res.status}" succeeded.`);
    } catch (err) {
      setStatus(err instanceof ApiError ? err.message : 'Admin action failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 id="admin-drawer-title" className="section-title" style={{ fontSize: 17 }}>
            Admin simulator · {matchId}
          </h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void run('start')}>
            <Play size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>Start loop</span>
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('pause')}>
            <Pause size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>Pause</span>
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('reset')}>
            <RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>New cycle</span>
          </button>
        </div>

        <div>
          <label htmlFor="sim-speed" className="meta-text" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Ball interval</span>
            <span className="mono">{intervalMs} ms</span>
          </label>
          <input
            id="sim-speed"
            type="range"
            min={1000}
            max={5000}
            step={500}
            value={intervalMs}
            onChange={(e) => setIntervalMs(Number(e.target.value))}
            style={{ width: '100%', marginTop: 6 }}
          />
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            style={{ marginTop: 6 }}
            onClick={() => void run('set_speed')}
          >
            Apply speed
          </button>
        </div>

        <div>
          <div className="meta-text" style={{ marginBottom: 8 }}>Trigger delivery</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
            {[0, 1, 2, 4, 6].map((r) => (
              <button
                key={r}
                type="button"
                className="btn btn-sm mono"
                disabled={busy}
                onClick={() => void run('step', { runsBatter: r, extraType: 'none' })}
              >
                {r}
              </button>
            ))}
            <button
              type="button"
              className="btn btn-sm mono"
              disabled={busy}
              onClick={() => void run('step', { extraType: 'wide', runsExtras: 1 })}
            >
              Wd
            </button>
            <button
              type="button"
              className="btn btn-sm mono"
              disabled={busy}
              onClick={() => void run('step', { extraType: 'no_ball', runsExtras: 1, runsBatter: 1 })}
            >
              Nb+1
            </button>
            <button
              type="button"
              className="btn btn-sm mono"
              disabled={busy}
              style={{ color: 'var(--color-wicket)', borderColor: 'var(--color-wicket)' }}
              onClick={() => void run('step', { isWicket: true, wicketType: 'bowled' })}
            >
              W
            </button>
          </div>
        </div>

        {status ? (
          <div className="banner banner--ok" role="status">
            <span>{status}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
