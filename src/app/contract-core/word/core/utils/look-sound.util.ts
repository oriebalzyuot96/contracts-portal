import { DestroyRef, effect, inject, Signal, untracked } from '@angular/core';
import { Cue } from '../enums/cue.enum';
import { SoundService } from '../services/sound/sound.service';

/**
 * A soft whoosh when the calling component opens and again when it closes. Silent outside an
 * editor (no SoundService) and in the Simple design. Call from a constructor.
 */
export function whooshWhileOpen(): void {
  const sound = inject(SoundService, { optional: true });
  if (!sound) return;
  sound.play(Cue.Whoosh);
  inject(DestroyRef).onDestroy(() => sound.play(Cue.Whoosh));
}

/** A soft whoosh each time `open` turns true. Call from a constructor. */
export function whooshOnOpen(open: Signal<boolean>): void {
  const sound = inject(SoundService, { optional: true });
  if (!sound) return;
  effect(() => {
    if (open()) untracked(() => sound.play(Cue.Whoosh));
  });
}
