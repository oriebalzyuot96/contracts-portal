import { inject, Injectable, signal } from '@angular/core';
import { Cue } from '../../enums/cue.enum';
import { SoundService } from '../sound/sound.service';
import type { Person } from './models/editor-events.model';
import { CollabStatus } from '../../enums/collab-status.enum';

/**
 * What other services tell the editor's Advanced design about: people coming and going, locks
 * being freed, the room connecting, reading aloud starting and stopping. A service that has this
 * injects it optionally and calls it; without it nothing happens, so those services never depend
 * on the design.
 */
@Injectable()
export class EditorEventsService {
  private readonly sound = inject(SoundService);
  /** The co-editing room's status, for the people list's loading skeleton. */
  readonly collabStatus = signal<CollabStatus>(CollabStatus.Off);
  private reading = 'idle';

  /** Someone other than `me` joined or left the room between two lists of people. */
  usersChanged(before: readonly Person[], after: readonly Person[], me: string | null): void {
    const ids = (list: readonly Person[]) => new Set(list.map(p => p.id).filter(id => id !== me));
    const was = ids(before);
    const now = ids(after);
    if ([...now].some(id => !was.has(id)) || [...was].some(id => !now.has(id)))
      this.sound.play(Cue.Notify);
  }

  /** A block someone else was holding is free again. Locks map a block key to the connection holding it. */
  locksChanged(
    before: Record<string, string>,
    after: Record<string, string>,
    me: string | null
  ): void {
    if (Object.entries(before).some(([key, holder]) => holder !== me && !after[key]))
      this.sound.play(Cue.Notify);
  }

  /** Reading aloud went from one status to another: playing, paused or idle. */
  readAloudChanged(status: string): void {
    const was = this.reading;
    this.reading = status;
    if (status === 'playing' && was === 'idle') this.sound.play(Cue.ListenStart);
    else if (status === 'idle' && was !== 'idle') this.sound.play(Cue.ListenStop);
  }
}
