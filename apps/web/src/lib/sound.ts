/**
 * Synthesized Broadcast Cricket Foley (Web Audio API — zero MP3 downloads, zero cost).
 * Produces a realistic willow bat-on-ball knock, stump/bail clatter on wickets,
 * and subtle low-pass stadium swell on sixes & wickets.
 * Strictly opt-in (off by default, toggled via Sound button or `M` key).
 */
let ctx: AudioContext | null = null;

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

export function playOutcomeCue(kind: 'four' | 'six' | 'wicket'): void {
  if (kind === 'wicket') {
    // Timber stump clatter (3 staggered wooden knocks) + dramatic stadium roar swell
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
    // Sweet-spot willow thwack + warm stadium swell
    playTone(260, 0.09, 0.09, 'triangle', 0);
    playNoiseBurst(0.05, 1150, 'bandpass', 0.18, 0);
    playNoiseBurst(0.8, 620, 'lowpass', 0.075, 0.07, 0.22);
    playTone(587.33, 0.22, 0.03, 'sine', 0.12);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.([45, 25, 45]);
    }
    return;
  }

  // Crisp boundary bat knock + light cheer shimmer
  playTone(220, 0.065, 0.065, 'triangle', 0);
  playNoiseBurst(0.04, 1300, 'bandpass', 0.12, 0);
  playNoiseBurst(0.38, 680, 'lowpass', 0.04, 0.05, 0.1);
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate?.(30);
  }
}
