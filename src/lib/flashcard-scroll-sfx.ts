import { Rating } from 'ts-fsrs';

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  volume: number,
  type: OscillatorType = 'sine',
  delaySec: number = 0
): void {
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, start);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.01);
}

/** Subtle velvety tick when snapping to another card while scrolling. */
export function playSwipeTick(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 210, 320, 0.045, 0.028, 'triangle');
  } catch {
    // Ignore audio context errors
  }
}

/** Crisp bubble pop when tapping a card to reveal the answer. */
export function playRevealPop(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 480, 760, 0.075, 0.045, 'sine');
  } catch {
    // Ignore
  }
}

/** Musical feedback chime tailored to each FSRS rating + combo pitch boost. */
export function playRateSfx(rating: Rating, combo: number = 0): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const pitchBoost = Math.min(1.35, 1 + combo * 0.025);

    if (rating === Rating.Easy) {
      playTone(ctx, 523.25 * pitchBoost, 523.25 * pitchBoost, 0.09, 0.055, 'sine', 0);
      playTone(ctx, 659.25 * pitchBoost, 659.25 * pitchBoost, 0.09, 0.055, 'sine', 0.055);
      playTone(ctx, 783.99 * pitchBoost, 880 * pitchBoost, 0.14, 0.06, 'sine', 0.11);
    } else if (rating === Rating.Good) {
      playTone(ctx, 493.88 * pitchBoost, 493.88 * pitchBoost, 0.08, 0.045, 'sine', 0);
      playTone(ctx, 659.25 * pitchBoost, 659.25 * pitchBoost, 0.12, 0.05, 'sine', 0.055);
    } else if (rating === Rating.Hard) {
      playTone(ctx, 392, 440, 0.1, 0.04, 'triangle', 0);
    } else {
      // Again: soft encouraging low boop
      playTone(ctx, 260, 175, 0.14, 0.045, 'triangle', 0);
    }
  } catch {
    // Ignore
  }
}

/** Celebratory chord when hitting a streak combo milestone (5x, 10x, 15x...). */
export function playComboMilestone(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      playTone(ctx, n, n, 0.22, 0.045, 'triangle', idx * 0.045);
    });
  } catch {
    // Ignore
  }
}

/** Warm completion fanfare when finishing a batch/session. */
export function playCompleteFanfare(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 523.25, 523.25, 0.12, 0.05, 'sine', 0);
    playTone(ctx, 659.25, 659.25, 0.12, 0.05, 'sine', 0.09);
    playTone(ctx, 783.99, 783.99, 0.14, 0.055, 'sine', 0.18);
    playTone(ctx, 1046.5, 1046.5, 0.3, 0.06, 'sine', 0.27);
  } catch {
    // Ignore
  }
}

/** Soft sparkle tick when peeking a hint. */
export function playHintTick(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 660, 880, 0.06, 0.035, 'sine');
  } catch {
    // Ignore
  }
}

/** Crisp switch click when toggling Hands-Free Auto-Reels mode. */
export function playAutoToggle(enabled: boolean): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    if (enabled) {
      playTone(ctx, 440, 660, 0.08, 0.04, 'sine', 0);
    } else {
      playTone(ctx, 580, 380, 0.08, 0.035, 'triangle', 0);
    }
  } catch {
    // Ignore
  }
}

/** Soft tactile bloom when the hold-to-review radial menu opens. */
export function playRadialOpen(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 280, 480, 0.06, 0.038, 'sine', 0);
  } catch {
    // Ignore
  }
}

/** Micro detent tick when sliding across radial review directions. */
export function playRadialTick(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 560, 720, 0.028, 0.028, 'triangle', 0);
  } catch {
    // Ignore
  }
}

/** Gentle muted thud when trying to scroll past an unreviewed card. */
export function playLockedBump(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 145, 95, 0.075, 0.045, 'triangle', 0);
  } catch {
    // Ignore
  }
}

/** Gentle mobile haptic feedback (no-op on desktop/unsupported browsers). */
export function triggerHaptic(pattern: number | number[] = 8): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore
    }
  }
}
