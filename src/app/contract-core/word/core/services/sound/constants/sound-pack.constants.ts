import { Cue } from '../../../enums/cue.enum';
import { Tone } from '../../../models/sound.models';

/** In the Advanced design the same cue again within this many milliseconds is dropped. */
export const PACK_GAP_MS = 150;

/** Cues the Simple design keeps silent. */
export const ADVANCED_ONLY_CUES: readonly Cue[] = [Cue.Whoosh, Cue.Notify, Cue.ListenStop];

/**
 * The Advanced design's sound pack: softer, rounder versions of the outcome cues plus the motion
 * cues (whoosh, notification, dictation ticks). Gains stay low; a cue missing here plays its
 * Simple tones. Every first pitch differs from the Simple one, which the tests rely on.
 */
export const PACK_TONES: Partial<Record<Cue, Tone[]>> = {
  [Cue.Tick]: [{ f0: 1480, f1: 1120, d: 0.035, g: 0.02 }],
  [Cue.Pop]: [
    { f0: 380, f1: 920, d: 0.09, g: 0.05 },
    { f0: 1240, f1: 1260, d: 0.05, g: 0.014, at: 0.05 },
  ],
  [Cue.Success]: [1046.5, 1318.51, 1567.98].map((f, i) => ({ f0: f, f1: f, d: 0.55 - i * 0.08, g: 0.028 - i * 0.005, at: i * 0.07 })),
  [Cue.Accept]: [
    { f0: 1174.66, f1: 1174.66, d: 0.32, g: 0.024 },
    { f0: 1760, f1: 1760, d: 0.28, g: 0.014, at: 0.06 },
  ],
  [Cue.Error]: [
    { f0: 330, f1: 311, d: 0.32, g: 0.035 },
    { f0: 247, f1: 247, d: 0.4, g: 0.026, at: 0.12 },
  ],
  [Cue.Whoosh]: [{ f0: 420, f1: 2600, d: 0.22, g: 0.05, noise: true }],
  [Cue.Notify]: [
    { f0: 659.25, f1: 659.25, d: 0.18, g: 0.026 },
    { f0: 987.77, f1: 987.77, d: 0.26, g: 0.024, at: 0.12 },
  ],
  [Cue.ListenStart]: [{ f0: 880, f1: 1400, d: 0.06, g: 0.028 }],
  [Cue.ListenStop]: [{ f0: 1390, f1: 870, d: 0.06, g: 0.028 }],
};
