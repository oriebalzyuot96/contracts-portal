import { Cue, SoundVolume } from '../../../enums/cue.enum';
import { Tone } from '../../../models/sound.models';

/** The same cue again within this many milliseconds is dropped. */
export const CUE_GAP_MS = 40;

/** Master gain per volume step; even High stays well under full scale. */
export const VOLUME_GAIN: Record<SoundVolume, number> = {
  [SoundVolume.Low]: 0.22,
  [SoundVolume.Normal]: 0.5,
  [SoundVolume.High]: 0.9,
};

/** Each cue's tones; an empty list is silent. Accept and ListenStart sound like Tick here; every other first pitch is distinct, which the tests rely on. */
export const CUE_TONES: Record<Cue, Tone[]> = {
  [Cue.Tick]: [{ f0: 1250, f1: 820, d: 0.05, g: 0.04 }],
  [Cue.Pop]: [{ f0: 460, f1: 780, d: 0.12, g: 0.06 }],
  [Cue.Snap]: [{ f0: 1600, f1: 1500, d: 0.03, g: 0.03 }],
  [Cue.Switch]: [{ f0: 700, f1: 1050, d: 0.08, g: 0.045, type: 'triangle' }],
  [Cue.Remove]: [{ f0: 520, f1: 260, d: 0.12, g: 0.05, type: 'triangle' }],
  [Cue.Success]: [523.25, 659.25, 783.99].map((f, i) => ({ f0: f, f1: f * 1.004, d: 0.24 + i * 0.05, g: 0.05, at: i * 0.08 })),
  [Cue.Error]: [
    { f0: 220, f1: 165, d: 0.14, g: 0.08, type: 'triangle' },
    { f0: 196, f1: 147, d: 0.18, g: 0.07, type: 'triangle', at: 0.15 },
  ],
  [Cue.Accept]: [{ f0: 1250, f1: 820, d: 0.05, g: 0.04 }],
  [Cue.Whoosh]: [],
  [Cue.Notify]: [],
  [Cue.ListenStart]: [{ f0: 1250, f1: 820, d: 0.05, g: 0.04 }],
  [Cue.ListenStop]: [],
};
