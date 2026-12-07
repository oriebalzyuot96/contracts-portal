import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Cue, SoundVolume } from '../../enums/cue.enum';
import { parseEnum } from '../../enums/display.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { Tone } from '../../models/sound.models';
import { StorageService } from '../storage/storage.service';
import { EditorFeaturesService } from '../editor-features/editor-features.service';
import { CUE_GAP_MS, CUE_TONES, VOLUME_GAIN } from './constants/sound.constants';
import { AppearanceService } from '../appearance/appearance.service';
import { AppSoundService } from 'src/app/core/services/appearance/app-sound.service';
import { ADVANCED_ONLY_CUES, PACK_GAP_MS, PACK_TONES } from './constants/sound-pack.constants';

const NOISE_SECONDS = 1;

/**
 * Short interface sounds synthesized with Web Audio: no audio files. On by default and quiet.
 * Callers play a cue for an outcome (added, deleted, saved, failed), never for typing or caret
 * moves; repeats of one cue are throttled here. Nothing plays before the first user gesture.
 */
@Injectable()
export class SoundService {
  private readonly storage = inject(StorageService);
  private readonly features = inject(EditorFeaturesService);
  private readonly appearance = inject(AppearanceService);
  /** The sound switch of the whole application: off there, the editor is silent too. */
  private readonly appSound = inject(AppSoundService);
  readonly enabled = signal(this.storage.readText(StorageKey.Sound) !== 'off');
  readonly volume = signal(parseEnum(SoundVolume, this.storage.readText(StorageKey.SoundVolume), SoundVolume.Low));
  private ctx: AudioContext | null = null;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      void this.ctx?.close().catch(() => undefined);
      this.ctx = null;
    });
  }
  private out: GainNode | null = null;
  private readonly last = new Map<Cue, number>();
  private noise: AudioBuffer | null = null;
  /** Hears every cue played, sound on or off, so the Advanced design can answer it with motion. */
  onCue: ((cue: Cue) => void) | null = null;

  setEnabled(on: boolean): void {
    this.enabled.set(on);
    this.storage.writeText(StorageKey.Sound, on ? 'on' : 'off');
    if (on) this.play(Cue.Tick);
  }

  setVolume(volume: SoundVolume): void {
    this.volume.set(volume);
    this.storage.writeText(StorageKey.SoundVolume, volume);
    if (this.out) this.out.gain.value = VOLUME_GAIN[volume];
    this.play(Cue.Tick);
  }

  reset(): void {
    this.enabled.set(true);
    this.volume.set(SoundVolume.Low);
    this.storage.writeText(StorageKey.Sound, 'on');
    this.storage.writeText(StorageKey.SoundVolume, SoundVolume.Low);
    if (this.out) this.out.gain.value = VOLUME_GAIN[SoundVolume.Low];
  }

  /** The tones a cue plays in the current design; empty when it stays silent. */
  tonesFor(cue: Cue): Tone[] {
    if (!this.appearance.advanced()) return ADVANCED_ONLY_CUES.includes(cue) ? [] : CUE_TONES[cue];
    return PACK_TONES[cue] ?? CUE_TONES[cue];
  }

  play(cue: Cue): void {
    this.onCue?.(cue);
    if (!this.features.sounds() || !this.enabled() || !userHasInteracted()) return;
    if (!this.appSound.available || !this.appSound.enabled()) return;
    const tones = this.tonesFor(cue);
    if (!tones.length) return;
    const now = performance.now();
    const gap = this.appearance.advanced() ? PACK_GAP_MS : CUE_GAP_MS;
    if (now - (this.last.get(cue) ?? -Infinity) < gap) return;
    this.last.set(cue, now);
    try {
      const ctx = this.audio();
      const start = () => tones.forEach((t) => this.tone(ctx, t));
      if (ctx.state === 'suspended') void ctx.resume().then(start, () => undefined);
      else start();
    } catch {
      // No audio device, or the browser refused: the interface stays silent.
    }
  }

  private audio(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const lowpass = this.ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 5200;
      this.out = this.ctx.createGain();
      this.out.gain.value = VOLUME_GAIN[this.volume()];
      this.out.connect(lowpass).connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private tone(ctx: AudioContext, { f0, f1, d, g, type = 'sine', at = 0, noise = false }: Tone): void {
    if (!this.out) return;
    const t = ctx.currentTime + at;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(g, t + (noise ? d * 0.4 : Math.min(0.012, d / 3)));
    gain.gain.linearRampToValueAtTime(0, t + d);
    gain.connect(this.out);
    if (noise) return this.sweep(ctx, gain, f0, f1, t, d);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.linearRampToValueAtTime(f1, t + d);
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + d + 0.03);
  }

  /** White noise through a band-pass filter swept from f0 to f1: a soft whoosh. */
  private sweep(ctx: AudioContext, gain: GainNode, f0: number, f1: number, t: number, d: number): void {
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * NOISE_SECONDS), ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.2;
    band.frequency.setValueAtTime(f0, t);
    band.frequency.linearRampToValueAtTime(f1, t + d);
    band.connect(gain);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.connect(band);
    src.start(t);
    src.stop(t + d + 0.03);
  }
}

/** Browsers block audio before a gesture; checking first avoids a context that never starts. */
function userHasInteracted(): boolean {
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return activation ? activation.hasBeenActive : true;
}
