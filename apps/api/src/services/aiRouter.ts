import type { AppConfig } from '../config/env.js';

export type AiSource = 'deterministic' | 'groq' | 'gemini';
export type AiTier = 'fast' | 'smart';

export interface AiCompletionRequest {
  system: string;
  user: string;
  tier?: AiTier;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
}

export interface AiCompletionResult {
  text: string;
  source: 'groq' | 'gemini';
}

interface ProviderState {
  cooldownUntil: number;
  consecutiveFailures: number;
}

const COOLDOWN_MS = 30_000;
const TRANSIENT_COOLDOWN_MS = 15_000;

/**
 * Zero-cost resilient AI router across Groq & Google Gemini free tiers.
 * Uses native Node fetch + AbortSignal timeout (no bulky SDKs).
 * Includes per-provider circuit breaker so 429/timeout blips failover seamlessly.
 */
export class AiRouter {
  private readonly preferredProvider: 'auto' | 'groq' | 'gemini';
  private readonly groqKey: string | undefined;
  private readonly groqFastModel: string;
  private readonly groqSmartModel: string;
  private readonly geminiKey: string | undefined;
  private readonly geminiModel: string;

  private readonly state: Record<'groq' | 'gemini', ProviderState> = {
    groq: { cooldownUntil: 0, consecutiveFailures: 0 },
    gemini: { cooldownUntil: 0, consecutiveFailures: 0 },
  };

  constructor(config: Pick<
    AppConfig,
    'GROQ_API_KEY' | 'GROQ_FAST_MODEL' | 'GROQ_SMART_MODEL' | 'GEMINI_API_KEY' | 'GEMINI_MODEL'
  > & { LLM_PROVIDER?: 'auto' | 'groq' | 'gemini' }) {
    this.preferredProvider = config.LLM_PROVIDER ?? 'auto';
    this.groqKey = config.GROQ_API_KEY?.trim() || undefined;
    this.groqFastModel = config.GROQ_FAST_MODEL;
    this.groqSmartModel = config.GROQ_SMART_MODEL;
    this.geminiKey = config.GEMINI_API_KEY?.trim() || undefined;
    this.geminiModel = config.GEMINI_MODEL;
  }

  hasAnyProvider(): boolean {
    return Boolean(this.groqKey || this.geminiKey);
  }

  private isAvailable(provider: 'groq' | 'gemini'): boolean {
    const key = provider === 'groq' ? this.groqKey : this.geminiKey;
    if (!key) return false;
    return Date.now() >= this.state[provider].cooldownUntil;
  }

  private recordSuccess(provider: 'groq' | 'gemini'): void {
    this.state[provider].consecutiveFailures = 0;
    this.state[provider].cooldownUntil = 0;
  }

  private recordFailure(provider: 'groq' | 'gemini', status?: number, detail?: string): void {
    const s = this.state[provider];
    s.consecutiveFailures += 1;
    const isHardStop = status === 401 || status === 403 || status === 404 || status === 429;
    if (isHardStop) {
      s.cooldownUntil = Date.now() + COOLDOWN_MS;
    } else if (s.consecutiveFailures >= 3) {
      s.cooldownUntil = Date.now() + TRANSIENT_COOLDOWN_MS;
    }
    console.warn(
      `[AiRouter] ${provider} failed (${status ?? detail ?? 'unknown'}, streak=${s.consecutiveFailures}${Date.now() < s.cooldownUntil ? ', cooldown active' : ''})`,
    );
  }

  async complete(req: AiCompletionRequest): Promise<AiCompletionResult | null> {
    const tier = req.tier ?? 'fast';
    const providers: Array<'groq' | 'gemini'> =
      this.preferredProvider === 'gemini'
        ? ['gemini', 'groq']
        : ['groq', 'gemini'];

    for (const provider of providers) {
      if (!this.isAvailable(provider)) continue;
      const result =
        provider === 'groq'
          ? await this.callGroq(req, tier)
          : await this.callGemini(req);
      if (result) return result;
    }

    return null;
  }

  private async callGroq(
    req: AiCompletionRequest,
    tier: AiTier,
  ): Promise<AiCompletionResult | null> {
    if (!this.groqKey) return null;
    const model = tier === 'fast' ? this.groqFastModel : this.groqSmartModel;

    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.groqKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: req.user },
          ],
          max_tokens: req.maxTokens ?? 160,
          temperature: req.temperature ?? 0.2,
          ...(req.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: AbortSignal.timeout(req.timeoutMs ?? 2500),
      });

      if (!response.ok) {
        this.recordFailure('groq', response.status);
        return null;
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (!text) {
        this.recordFailure('groq', undefined, 'empty_response');
        return null;
      }

      this.recordSuccess('groq');
      return { text, source: 'groq' };
    } catch (err) {
      this.recordFailure('groq', undefined, err instanceof Error ? err.name : 'fetch_error');
      return null;
    }
  }

  private async callGemini(req: AiCompletionRequest): Promise<AiCompletionResult | null> {
    if (!this.geminiKey) return null;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.geminiModel,
    )}:generateContent?key=${encodeURIComponent(this.geminiKey)}`;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: 'user', parts: [{ text: req.user }] }],
          generationConfig: {
            maxOutputTokens: req.maxTokens ?? 160,
            temperature: req.temperature ?? 0.2,
            ...(req.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
        signal: AbortSignal.timeout(req.timeoutMs ?? 9000),
      });

      if (!response.ok) {
        this.recordFailure('gemini', response.status);
        return null;
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) {
        this.recordFailure('gemini', undefined, 'empty_response');
        return null;
      }

      this.recordSuccess('gemini');
      return { text, source: 'gemini' };
    } catch (err) {
      this.recordFailure('gemini', undefined, err instanceof Error ? err.name : 'fetch_error');
      return null;
    }
  }
}
