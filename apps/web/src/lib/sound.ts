/**
 * Real Recorded Stadium Crowd Audio + Free Live Radio Voice.
 * Audio files stored locally in `/public/audio/` (free Mixkit Sound Effects license, zero cost,
 * zero external runtime requests, cached offline by Service Worker):
 * - four.mp3:   Stadium crowd light applause (Mixkit #362)
 * - six.mp3:    Stadium joy shouting crowd (Mixkit #3022)
 * - wicket.mp3: Huge crowd cheering victory (Mixkit #462)
 *
 * Strictly opt-in (off by default; `M` toggles stadium cheering, `R` toggles live radio voice).
 */
type OutcomeKind = 'four' | 'six' | 'wicket';

const AUDIO_PATHS: Record<OutcomeKind, string> = {
  four: '/audio/four.mp3',
  six: '/audio/six.mp3',
  wicket: '/audio/wicket.mp3',
};

// Broadcast trim windows & balanced peak volumes so clips stay punchy and never drown commentary
const CLIP_CONFIG: Record<OutcomeKind, { maxSec: number; volume: number; fadeSec: number }> = {
  four: { maxSec: 2.8, volume: 0.55, fadeSec: 0.65 },
  six: { maxSec: 3.8, volume: 0.72, fadeSec: 0.85 },
  wicket: { maxSec: 3.6, volume: 0.72, fadeSec: 0.85 },
};

let ctx: AudioContext | null = null;
const decodedCache = new Map<OutcomeKind, AudioBuffer>();
let loadingPromise: Promise<void> | null = null;
let activeSource: AudioBufferSourceNode | null = null;
let activeGain: GainNode | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) ctx = new AudioCtx();
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

/** Preloads & decodes all 3 local stadium MP3s into memory for instant (<10ms) playback. */
export function preloadStadiumAudio(): Promise<void> {
  if (loadingPromise) return loadingPromise;
  const audio = getAudioContext();
  if (!audio) return Promise.resolve();

  loadingPromise = Promise.allSettled(
    (Object.keys(AUDIO_PATHS) as OutcomeKind[]).map(async (kind) => {
      if (decodedCache.has(kind)) return;
      const res = await fetch(AUDIO_PATHS[kind]);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const decoded = await audio.decodeAudioData(buf);
      decodedCache.set(kind, decoded);
    }),
  ).then(() => undefined);

  return loadingPromise;
}

export function stopStadiumAudio(): void {
  if (activeGain && ctx) {
    const now = ctx.currentTime;
    activeGain.gain.cancelScheduledValues(now);
    activeGain.gain.linearRampToValueAtTime(0.0001, now + 0.18);
  }
  const src = activeSource;
  activeSource = null;
  activeGain = null;
  if (src) {
    setTimeout(() => {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    }, 200);
  }
}

/** Quiet confirmation tone when user toggles Stadium Audio ON (`M`). */
export function playAudioReadyCue(): void {
  const audio = getAudioContext();
  if (!audio) return;
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const g = audio.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(523.25, now);
  osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.08);
  g.gain.setValueAtTime(0.04, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  osc.connect(g);
  g.connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.17);
}

export function startStadiumAmbience(): void {
  void preloadStadiumAudio();
  playAudioReadyCue();
}

export function stopStadiumAmbience(): void {
  stopStadiumAudio();
}

export function playOutcomeCue(kind: OutcomeKind): void {
  const audio = getAudioContext();
  if (!audio) return;

  if (kind === 'wicket' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate?.([70, 35, 110]);
  } else if (kind === 'six' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate?.([45, 25, 45]);
  } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate?.(30);
  }

  const startPlay = (buffer: AudioBuffer) => {
    stopStadiumAudio();
    const cfg = CLIP_CONFIG[kind];
    const playLen = Math.min(cfg.maxSec, buffer.duration);
    const now = audio.currentTime;

    const src = audio.createBufferSource();
    src.buffer = buffer;

    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(cfg.volume, now + 0.06);
    const fadeStart = Math.max(now + 0.12, now + playLen - cfg.fadeSec);
    gain.gain.setValueAtTime(cfg.volume, fadeStart);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + playLen);

    src.connect(gain);
    gain.connect(audio.destination);
    src.start(now);
    src.stop(now + playLen + 0.04);

    activeSource = src;
    activeGain = gain;
  };

  const cached = decodedCache.get(kind);
  if (cached) {
    startPlay(cached);
    return;
  }

  void preloadStadiumAudio().then(() => {
    const loaded = decodedCache.get(kind);
    if (loaded) startPlay(loaded);
  });
}

/** Free browser-native live radio commentary (prefers Indian / British English voices). */
export function speakCommentary(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    const preferred =
      voices.find((v) => /en-IN/i.test(v.lang)) ??
      voices.find((v) => /en-GB/i.test(v.lang)) ??
      voices.find((v) => /en/i.test(v.lang));
    if (preferred) utter.voice = preferred;
    utter.rate = 1.04;
    utter.pitch = 0.98;
    utter.volume = 0.85;
    synth.speak(utter);
  } catch {
    // Graceful no-op on restricted browsers
  }
}

export function stopCommentary(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // No-op
  }
}
