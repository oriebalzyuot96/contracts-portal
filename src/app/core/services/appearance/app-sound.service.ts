import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { APPEARANCE_FEATURES } from './appearance-features';
import { AppearanceStorageKey, SoundCue } from './appearance.enums';
import { Tone } from './appearance.models';
import { appearanceStorage } from './appearance-storage';
import {
  ANY_CUE_GAP_MS,
  ATTACK_S,
  balancedPeak,
  BELL_PARTIAL,
  CUE_GAP_MS,
  CUE_TONES,
  SOFTEN_HZ,
  SOUND_GAIN,
} from './app-sound.constants';
import { prefersReducedMotion } from './view-transition.util';

/** The level an exponential fade can reach; Web Audio cannot ramp exponentially to zero. */
const SILENT = 0.0001;

/** The longest the audio setup waits for an idle moment after the first input. */
const WARM_UP_TIMEOUT_MS = 2000;

/**
 * Short interface sounds synthesized with Web Audio, no audio files. On by default and quiet; the
 * header panel turns them off. Every tone goes through a soft low-pass and a gentle limiter, so
 * cues sound alike in loudness and never clip when they overlap. Under reduced motion a cue plays
 * only its first note. Nothing plays before the first user gesture or while the tab is hidden, and
 * a cue that arrives before the audio is set up is skipped while the setup runs at an idle moment.
 */
@Injectable({ providedIn: 'root' })
export class AppSoundService {
  /** False when the environment turns sound off: nothing plays and the switch is hidden. */
  readonly available = inject(APPEARANCE_FEATURES).sound;
  readonly enabled = signal(appearanceStorage.read(AppearanceStorageKey.Sound) === 'on'); 
  
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private readonly last = new Map<SoundCue, number>();
  private lastAny = -Infinity;
  private warmUpScheduled = false;

  constructor() {
    this.warmUpAfterFirstInput();
  }

  setEnabled(on: boolean): void {
    this.enabled.set(on);
    appearanceStorage.write(AppearanceStorageKey.Sound, on ? 'on' : 'off');
    if (on) this.play(SoundCue.Switch);
  }

  reset(): void {
    this.enabled.set(true);
    appearanceStorage.write(AppearanceStorageKey.Sound, null);
  }

  play(cue: SoundCue): void {
    if (!this.canPlay()) return;
    // Building the context inside the click would freeze it for a few hundred milliseconds;
    // this one cue is skipped instead and the setup runs when the page is idle.
    if (!this.ctx) {
      this.scheduleWarmUp();
      return;
    }
    const now = performance.now();
    if (
      now - (this.last.get(cue) ?? -Infinity) < CUE_GAP_MS ||
      now - this.lastAny < ANY_CUE_GAP_MS
    ) {
      return;
    }
    this.last.set(cue, now);
    this.lastAny = now;
    const tones =
      typeof document !== 'undefined' && prefersReducedMotion(document)
        ? CUE_TONES[cue].slice(0, 1)
        : CUE_TONES[cue];
    try {
      const ctx = this.audio();
      const start = () => tones.forEach(t => this.tone(ctx, t));
      if (ctx.state === 'suspended') void ctx.resume().then(start, () => undefined);
      else start();
    } catch {
      // No audio device, or the browser refused: the interface stays silent.
    }
  }

  private canPlay(): boolean {
    return (
      this.available &&
      this.enabled() &&
      userHasInteracted() &&
      typeof AudioContext !== 'undefined' &&
      !(typeof document !== 'undefined' && document.hidden)
    );
  }

  /**
   * Creating an AudioContext blocks the main thread for a few hundred milliseconds, which froze
   * whatever click played the first cue. The first pointer or key press (a user gesture, so the
   * browser lets audio start) schedules the setup for an idle moment instead.
   */
  private warmUpAfterFirstInput(): void {
    if (!this.available || typeof window === 'undefined' || typeof AudioContext === 'undefined')
      return;
    const events = ['pointerdown', 'keydown'] as const;
    const stopListening = (): void =>
      events.forEach(type => window.removeEventListener(type, onFirstInput, true));
    const onFirstInput = (): void => {
      stopListening();
      this.scheduleWarmUp();
    };
    events.forEach(type =>
      window.addEventListener(type, onFirstInput, { capture: true, passive: true })
    );
    inject(DestroyRef).onDestroy(stopListening);
  }

  /** Builds the audio setup at the next idle moment, once; nothing when sound is off. */
  private scheduleWarmUp(): void {
    if (this.warmUpScheduled || this.ctx || typeof window === 'undefined') return;
    this.warmUpScheduled = true;
    const warm = (): void => {
      this.warmUpScheduled = false;
      if (!this.enabled() || this.ctx) return;
      try {
        this.audio();
      } catch {
        // No audio device: play() stays silent.
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(warm, { timeout: WARM_UP_TIMEOUT_MS });
    } else {
      setTimeout(warm, 0);
    }
  }

  /** Master chain: gain, a soft low-pass to take the edge off, and a gentle limiter. */
  private audio(): AudioContext {
    if (!this.ctx) {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.gain.value = SOUND_GAIN;
      const soften = ctx.createBiquadFilter();
      soften.type = 'lowpass';
      soften.frequency.value = SOFTEN_HZ;
      soften.Q.value = 0.5;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -18;
      limiter.knee.value = 12;
      limiter.ratio.value = 4;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      gain.connect(soften);
      soften.connect(limiter);
      limiter.connect(ctx.destination);
      this.ctx = ctx;
      this.out = gain;
    }
    return this.ctx;
  }

  private tone(ctx: AudioContext, { f0, f1, d, g, type = 'sine', at = 0 }: Tone): void {
    if (!this.out) return;
    const t = ctx.currentTime + at;
    const peak = balancedPeak(g, f0);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime(peak, t + ATTACK_S);
    envelope.gain.exponentialRampToValueAtTime(SILENT, t + d);
    envelope.connect(this.out);
    const bell = type === 'bell';
    this.voice(ctx, bell ? 'sine' : type, f0, f1, t, d, envelope);
    if (bell) {
      const partial = ctx.createGain();
      partial.gain.value = BELL_PARTIAL;
      partial.connect(envelope);
      this.voice(ctx, 'sine', f0 * 2, f1 * 2, t, d, partial);
    }
  }

  private voice(
    ctx: AudioContext,
    type: OscillatorType,
    f0: number,
    f1: number,
    t: number,
    d: number,
    into: AudioNode
  ): void {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + d);
    osc.connect(into);
    osc.start(t);
    osc.stop(t + d + 0.03);
  }
}

/** Browsers block audio before a gesture; checking first avoids a context that never starts. */
function userHasInteracted(): boolean {
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } })
    .userActivation;
  return activation ? activation.hasBeenActive : true;
}
