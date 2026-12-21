import type { BallEvent, MatchSummary } from '@krikbuzz/shared';

const PREFIX = 'krikbuzz-offline-v1:';

export interface OfflineMatchSnapshot {
  match: MatchSummary;
  balls: BallEvent[];
  savedAt: string;
}

export function saveOfflineSnapshot(match: MatchSummary, balls: BallEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: OfflineMatchSnapshot = {
      match,
      balls: balls.slice(-60),
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(`${PREFIX}${match.id}`, JSON.stringify(payload));
  } catch {
    // Storage quota exceeded or unavailable
  }
}

export function loadOfflineSnapshot(matchId: string): OfflineMatchSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${PREFIX}${matchId}`);
    if (!raw) return null;
    return JSON.parse(raw) as OfflineMatchSnapshot;
  } catch {
    return null;
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
