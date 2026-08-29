/* Synthesized sound effects via the Web Audio API — no audio assets needed.
 * Every function is a safe no-op when sound is disabled or AudioContext is
 * unavailable (jsdom, autoplay restrictions before a user gesture). */

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

interface ToneOptions {
  type?: OscillatorType;
  delay?: number;
  duration?: number;
  gain?: number;
}

function tone(frequency: number, options: ToneOptions = {}): void {
  const audio = context();
  if (!audio) return;
  const { type = 'sine', delay = 0, duration = 0.18, gain = 0.12 } = options;
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  envelope.gain.setValueAtTime(gain, start);
  envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
  oscillator.connect(envelope).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

export function playCorrect(enabled: boolean): void {
  if (!enabled) return;
  tone(880);
  tone(1318.5, { delay: 0.12, duration: 0.3 });
}

export function playWrong(enabled: boolean): void {
  if (!enabled) return;
  tone(196, { type: 'sawtooth', duration: 0.35, gain: 0.08 });
  tone(185, { type: 'sawtooth', delay: 0.18, duration: 0.35, gain: 0.08 });
}

export function playFlourish(enabled: boolean): void {
  if (!enabled) return;
  // Rising arpeggio for the Daily Double / Final reveal.
  [523.25, 659.25, 783.99, 1046.5].forEach((frequency, i) =>
    tone(frequency, { delay: i * 0.09, duration: 0.25 }),
  );
}

export function playTimesUp(enabled: boolean): void {
  if (!enabled) return;
  tone(440, { duration: 0.25 });
  tone(440, { delay: 0.3, duration: 0.25 });
}
