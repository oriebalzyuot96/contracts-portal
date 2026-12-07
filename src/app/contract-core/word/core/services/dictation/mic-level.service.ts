import { DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { MotionPreference } from '../../enums/display.enum';
import { Cancel, scheduleEvery } from '../../utils/schedule.util';
import { DisplayService } from '../display/display.service';
import type { LevelSource } from './models/mic-level.model';

/** RMS of a quiet room is near 0 and of speech around 0.1 to 0.3; this spreads speech over the meter. */
const GAIN = 4;

async function openMicrophone(): Promise<LevelSource | null> {
  const media = globalThis.navigator?.mediaDevices;
  const Ctx = (globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!media?.getUserMedia || !Ctx) return null;
  const stream = await media.getUserMedia({ audio: true });
  const ctx = new Ctx();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  return {
    level: () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += ((v - 128) / 128) ** 2;
      return Math.min(1, Math.sqrt(sum / data.length) * GAIN);
    },
    close: () => {
      stream.getTracks().forEach(t => t.stop());
      void ctx.close().catch(() => undefined);
    },
  };
}

/** Opens the microphone for the level meter; resolves null where the browser has no audio API. */
export const MIC_LEVEL_SOURCE = new InjectionToken<() => Promise<LevelSource | null>>(
  'dictation mic level',
  {
    providedIn: 'root',
    factory: () => openMicrophone,
  }
);

const FAST_MS = 60;
/** With reduced motion the meter steps a few times a second instead of moving smoothly. */
const CALM_MS = 300;

/**
 * The dictation banner's input level, from its own microphone stream next to recognition. It
 * runs only while listening; when the stream cannot be opened the meter just stays hidden.
 */
@Injectable()
export class MicLevelService {
  private readonly open = inject(MIC_LEVEL_SOURCE);
  private readonly display = inject(DisplayService);

  /** The microphone stream is open and the meter can show. */
  readonly active = signal(false);
  readonly level = signal(0);

  private source: LevelSource | null = null;
  private ticking: Cancel | null = null;
  private generation = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  async start() {
    if (this.active() || this.ticking) return;
    const mine = ++this.generation;
    let source: LevelSource | null = null;
    try {
      source = await this.open();
    } catch {
      source = null;
    }
    if (mine !== this.generation) return source?.close();
    if (!source) return;
    const open = source;
    this.source = open;
    this.active.set(true);
    this.ticking = scheduleEvery(
      () => this.level.set(open.level()),
      this.reduced() ? CALM_MS : FAST_MS
    );
  }

  stop() {
    this.generation++;
    this.ticking?.();
    this.ticking = null;
    this.source?.close();
    this.source = null;
    this.active.set(false);
    this.level.set(0);
  }

  private reduced(): boolean {
    const motion = this.display.settings().motion;
    if (motion !== MotionPreference.System) return motion === MotionPreference.Reduce;
    return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }
}
