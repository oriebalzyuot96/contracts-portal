import { SoundCue } from './appearance.enums';
import { Tone } from './appearance.models';

/** The same cue again within this many milliseconds is dropped. */
export const CUE_GAP_MS = 60;

/** Any cue within this many milliseconds of another is dropped, so two outcomes never stack. */
export const ANY_CUE_GAP_MS = 35;

/** Master gain after the per-tone levels; quiet on purpose. */
export const SOUND_GAIN = 0.22;

/** Every tone's peak level is capped here, so no cue is louder than the others. */
export const TONE_PEAK = 0.9;

/** Above this the low-pass filter softens the edge of every tone. */
export const SOFTEN_HZ = 4200;

/** Attack time; long enough to avoid a click, short enough to feel immediate. */
export const ATTACK_S = 0.008;

/** Level of the octave partial that gives chimes a soft bell colour (0 = pure tone). */
export const BELL_PARTIAL = 0.18;

/** Notes in Hz, so cues share one scale and sound related. */
const NOTE = {
  F4: 349.23,
  A4: 440,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880,
  C6: 1046.5,
  D6: 1174.66,
} as const;

/**
 * Each cue's tones; `g` is the tone's level before the cap and the loudness balance, `at` its
 * start in seconds. Under reduced motion only the first tone plays, so every cue's first tone
 * stands on its own. The first pitch of every cue is distinct, which the tests rely on.
 */
export const CUE_TONES: Record<SoundCue, Tone[]> = {
  // A light tap: short, high, no tail.
  [SoundCue.Tick]: [{ f0: NOTE.D6, f1: NOTE.A5, d: 0.045, g: 0.45 }],
  // Something opening: a small step up.
  [SoundCue.Open]: [{ f0: NOTE.D5, f1: NOTE.F5, d: 0.11, g: 0.6 }],
  // A setting turned on: a quick rising pair.
  [SoundCue.Switch]: [
    { f0: NOTE.E5, f1: NOTE.E5, d: 0.07, g: 0.55 },
    { f0: NOTE.A5, f1: NOTE.A5, d: 0.09, g: 0.5, at: 0.06 },
  ],
  // Something new: a two-note bell, the second note held a little.
  [SoundCue.Notify]: [
    { f0: NOTE.G5, f1: NOTE.G5, d: 0.16, g: 0.7, type: 'bell' },
    { f0: NOTE.C6, f1: NOTE.C6, d: 0.28, g: 0.6, type: 'bell', at: 0.11 },
  ],
  // Done: a rising major chord, the top note ringing out.
  [SoundCue.Success]: [
    { f0: NOTE.C5, f1: NOTE.C5, d: 0.18, g: 0.7, type: 'bell' },
    { f0: NOTE.E5, f1: NOTE.E5, d: 0.18, g: 0.65, type: 'bell', at: 0.075 },
    { f0: NOTE.G5, f1: NOTE.G5, d: 0.34, g: 0.65, type: 'bell', at: 0.15 },
  ],
  // A problem: two soft falling notes, low but never buzzy.
  [SoundCue.Error]: [
    { f0: NOTE.A4, f1: NOTE.A4 * 0.97, d: 0.16, g: 0.8 },
    { f0: NOTE.F4, f1: NOTE.F4 * 0.97, d: 0.24, g: 0.8, at: 0.13 },
  ],
};

/**
 * Balances loudness across pitches: the ear hears the 1-3 kHz range loudest, so higher tones are
 * turned down and lower ones up a little (a rough equal-loudness curve), then capped.
 */
export function balancedPeak(level: number, hz: number): number {
  const weight = Math.min(1.25, Math.max(0.55, Math.pow(700 / hz, 0.45)));
  return Math.min(TONE_PEAK, level * weight);
}
