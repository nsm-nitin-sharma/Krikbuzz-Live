/**
 * Synthesized Web Audio + subtle haptic cues (zero MP3 asset downloads).
 * Respects Apple Design principle #13: causality, harmony, restraint (off by default).
 */
let ctx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) ctx = new AudioCtx();
  return ctx;
}

function beep(freq: number, durationMs: number, volume = 0.06, type: OscillatorType = 'triangle') {
  const audio = getAudioContext();
  if (!audio) return;
  if (audio.state === 'suspended') {
    void audio.resume().catch(() => undefined);
  }
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audio.currentTime);
  gain.gain.setValueAtTime(volume, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + durationMs / 1000);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + durationMs / 1000);
}

export function playOutcomeCue(kind: 'four' | 'six' | 'wicket'): void {
  if (kind === 'wicket') {
    beep(240, 140, 0.08, 'sawtooth');
    setTimeout(() => beep(170, 220, 0.08, 'sawtooth'), 120);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.([80, 40, 120]);
    }
    return;
  }
  if (kind === 'six') {
    beep(523.25, 110, 0.06);
    setTimeout(() => beep(659.25, 130, 0.06), 90);
    setTimeout(() => beep(783.99, 180, 0.06), 180);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.([50, 30, 50]);
    }
    return;
  }
  beep(523.25, 110, 0.045);
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate?.(35);
  }
}
