import type {
  AskResponse,
  AuthResponse,
  BallEvent,
  ChatMessage,
  ExtraType,
  LeaderboardEntry,
  MatchSummary,
  PredictionBucket,
  PublicUser,
  WicketType,
} from '@krikbuzz/shared';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL?.replace(/\/$/, '') ||
  API_BASE.replace(/^http/, 'ws') + '/ws';

export interface UserPredictionItem {
  id: string;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  pointsAwarded: number | null;
}

export interface InningsSummaryItem {
  id: string;
  matchId: string;
  matchCycle: number;
  innings: 1 | 2;
  highlights: string[];
  summaryText: string;
  source: 'deterministic' | 'groq' | 'gemini';
  createdAt: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  opts: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers,
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    retryAfterSeconds?: number;
  };

  if (!res.ok) {
    const retryHeader = res.headers.get('Retry-After');
    const retryAfter =
      data.retryAfterSeconds ?? (retryHeader ? Number(retryHeader) : undefined);
    throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, retryAfter);
  }

  return data as T;
}

export const api = {
  health: () => request<{ status: 'ok' }>('/api/health'),
  signup: (email: string, password: string, name: string) =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),
  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: (token: string) => request<{ user: PublicUser }>('/api/auth/me', {}, token),

  listMatches: () => request<{ matches: MatchSummary[] }>('/api/matches'),
  getBallsSince: (matchId: string, since: number) =>
    request<{ balls: BallEvent[] }>(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`),
  getLeaderboard: (matchId: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
    ),
  getMyPredictions: (matchId: string, token: string) =>
    request<{ predictions: UserPredictionItem[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
      {},
      token,
    ),
  placePrediction: (
    matchId: string,
    body: { innings: 1 | 2; over: number; bucket: PredictionBucket },
    token: string,
  ) =>
    request<{ prediction: UserPredictionItem }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),

  getChat: (matchId: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(matchId)}/chat`),
  sendChat: (matchId: string, text: string, token: string) =>
    request<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token,
    ),

  askMatch: (matchId: string, question: string, token: string) =>
    request<AskResponse>(
      `/api/matches/${encodeURIComponent(matchId)}/ask`,
      { method: 'POST', body: JSON.stringify({ question }) },
      token,
    ),
  getSummaries: (matchId: string) =>
    request<{ summaries: InningsSummaryItem[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/summaries`,
    ),

  getVapidPublicKey: () =>
    request<{ enabled: boolean; publicKey: string | null }>('/api/push/vapid-public-key'),
  subscribePush: (matchId: string, subscription: PushSubscriptionJSON, token: string) =>
    request<{ subscribed: boolean }>(
      `/api/matches/${encodeURIComponent(matchId)}/push/subscribe`,
      {
        method: 'POST',
        body: JSON.stringify({
          endpoint: subscription.endpoint,
          keys: subscription.keys,
        }),
      },
      token,
    ),

  simulate: (
    matchId: string,
    payload: {
      action: 'start' | 'pause' | 'step' | 'reset' | 'set_speed';
      intervalMs?: number;
      customBall?: {
        runsBatter?: number;
        extraType?: ExtraType;
        runsExtras?: number;
        isWicket?: boolean;
        wicketType?: WicketType;
      };
    },
    token: string,
  ) =>
    request<{ status: string; running?: boolean; match?: MatchSummary }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),
};
