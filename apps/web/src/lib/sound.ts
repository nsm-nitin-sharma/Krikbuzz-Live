/**
 * Synthesized Broadcast Cricket Foley, Ambient Crowd Murmur & Free Live Radio Voice.
 * 100% browser-native Web Audio + Web Speech API — zero MP3 downloads, zero paid TTS, ₹0.
 * Strictly opt-in (off by default; `M` toggles stadium audio, `R` toggles live radio commentary).
 */
let ctx: AudioContext | null = null;
let ambienceNode: AudioBufferSourceNode | null = null;
let ambienceGain: GainNode | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) ctx = new AudioCtx();
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

function playNoiseBurst(
  durationSec: number,
  filterFreq: number,
  filterType: BiquadFilterType,
  peakGain: number,
  delaySec = 0,
  attackSec = 0.005,
) {
  const audio = getAudioContext();
  if (!audio) return;
  const sampleCount = Math.max(1, Math.floor(audio.sampleRate * durationSec));
  const buffer = audio.createBuffer(1, sampleCount, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }

  const src = audio.createBufferSource();
  src.buffer = buffer;

  const filter = audio.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(filterFreq, audio.currentTime + delaySec);

  const gain = audio.createGain();
  const start = audio.currentTime + delaySec;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peakGain, start + attackSec);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);
  src.start(start);
  src.stop(start + durationSec);
}

function playTone(freq: number, durationSec: number, peakGain: number, type: OscillatorType, delaySec = 0) {
  const audio = getAudioContext();
  if (!audio) return;
  const start = audio.currentTime + delaySec;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.52), start + durationSec);
  gain.gain.setValueAtTime(peakGain, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(start);
  osc.stop(start + durationSec);
}

/** Gentle whisper-quiet night-stadium pink-noise murmur bed (looped locally). */
export function startStadiumAmbience(): void {
  const audio = getAudioContext();
  if (!audio || ambienceNode) return;

  const len = audio.sampleRate * 4;
  const buffer = audio.createBuffer(1, len, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    data[i] = (b0 + b1 + b2 + white * 0.02) * 0.5;
  }

  const src = audio.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(420, audio.currentTime);

  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, audio.currentTime);
  gain.gain.linearRampToValueAtTime(0.028, audio.currentTime + 1.2);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);
  src.start();

  ambienceNode = src;
  ambienceGain = gain;
}

export function stopStadiumAmbience(): void {
  if (ambienceGain && ctx) {
    const now = ctx.currentTime;
    ambienceGain.gain.cancelScheduledValues(now);
    ambienceGain.gain.linearRampToValueAtTime(0.0001, now + 0.35);
  }
  const node = ambienceNode;
  ambienceNode = null;
  ambienceGain = null;
  if (node) {
    setTimeout(() => {
      try {
        node.stop();
      } catch {
        // Already stopped
      }
    }, 400);
  }
}

export function playOutcomeCue(kind: 'four' | 'six' | 'wicket'): void {
  if (ambienceGain && ctx) {
    const now = ctx.currentTime;
    const peak = kind === 'four' ? 0.065 : 0.11;
    ambienceGain.gain.cancelScheduledValues(now);
    ambienceGain.gain.linearRampToValueAtTime(peak, now + 0.2);
    ambienceGain.gain.exponentialRampToValueAtTime(0.028, now + 2.4);
  }

  if (kind === 'wicket') {
    playTone(420, 0.08, 0.08, 'triangle', 0);
    playNoiseBurst(0.07, 1600, 'bandpass', 0.16, 0.0);
    playTone(290, 0.09, 0.07, 'triangle', 0.055);
    playNoiseBurst(0.06, 2100, 'bandpass', 0.13, 0.055);
    playTone(185, 0.18, 0.09, 'sine', 0.1);
    playNoiseBurst(0.65, 520, 'lowpass', 0.07, 0.08, 0.14);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.([70, 35, 110]);
    }
    return;
  }

  if (kind === 'six') {
    playTone(260, 0.09, 0.09, 'triangle', 0);
    playNoiseBurst(0.05, 1150, 'bandpass', 0.18, 0);
    playNoiseBurst(0.8, 620, 'lowpass', 0.075, 0.07, 0.22);
    playTone(587.33, 0.22, 0.03, 'sine', 0.12);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.([45, 25, 45]);
    }
    return;
  }

  playTone(220, 0.065, 0.065, 'triangle', 0);
  playNoiseBurst(0.04, 1300, 'bandpass', 0.12, 0);
  playNoiseBurst(0.38, 680, 'lowpass', 0.04, 0.05, 0.1);
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate?.(30);
  }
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
