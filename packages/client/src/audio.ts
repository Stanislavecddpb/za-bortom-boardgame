const MUTE_KEY = 'zb:muted';

let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(val: boolean): void {
  muted = val;
  try {
    localStorage.setItem(MUTE_KEY, val ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function getCtx(): AudioContext | null {
  if (muted) return null;
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.12,
  delay = 0,
  freqEnd?: number,
): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    }
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // ignore audio block
  }
}

export function playTurnBell(): void {
  tone(660, 0.35, 'triangle', 0.1, 0, 620);
  tone(990, 0.45, 'sine', 0.06, 0.06);
}

export function playNavReveal(): void {
  tone(220, 0.5, 'sawtooth', 0.07, 0, 330);
  tone(440, 0.6, 'triangle', 0.09, 0.12, 520);
}

export function playFightClash(): void {
  tone(150, 0.25, 'sawtooth', 0.16, 0, 55);
  tone(420, 0.18, 'square', 0.09, 0.05, 110);
  tone(110, 0.35, 'triangle', 0.14, 0.14, 48);
}

export function playSplash(): void {
  tone(380, 0.4, 'sine', 0.12, 0, 95);
  tone(260, 0.45, 'triangle', 0.09, 0.08, 70);
}

export function playShark(): void {
  tone(92, 0.32, 'sawtooth', 0.12, 0);
  tone(98, 0.32, 'sawtooth', 0.14, 0.35);
  tone(92, 0.28, 'sawtooth', 0.15, 0.72);
  tone(98, 0.42, 'sawtooth', 0.18, 1.02, 70);
}

export function playFlare(): void {
  tone(320, 0.75, 'sawtooth', 0.08, 0, 1280);
  tone(880, 0.45, 'triangle', 0.1, 0.65, 440);
}

export function playLandHo(): void {
  tone(523.25, 0.28, 'triangle', 0.12, 0);
  tone(659.25, 0.28, 'triangle', 0.12, 0.16);
  tone(783.99, 0.36, 'triangle', 0.13, 0.32);
  tone(1046.5, 0.65, 'triangle', 0.14, 0.5);
}
