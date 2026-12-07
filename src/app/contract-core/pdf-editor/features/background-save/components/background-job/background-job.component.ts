import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  NgZone,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import {
  scheduleEvery,
  type Cancel,
} from '../../../../../word/core/utils/schedule.util';
import { BackgroundJobKind } from '../../../../enums/background-save-background-job-kind.enum';
import { BackgroundJobState } from '../../../../enums/background-save-background-job-state.enum';
import { BackgroundSaveService } from '../../services/background-save/background-save.service';

const TICK_MS = 1_000;

/**
 * The background job in progress: what is being done, how long it has taken (and how far it is,
 * when the library says), and a button to cancel it. It tells screen readers when a job starts
 * and how it ended.
 */
@Component({
  selector: 'dc-pdf-background-job',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './background-job.component.html',
  styleUrl: './background-job.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackgroundJobComponent {
  protected readonly service = inject(BackgroundSaveService);
  private stopTicking: Cancel | null = null;

  protected readonly State = BackgroundJobState;
  protected readonly kindKeys: Record<BackgroundJobKind, string> = {
    [BackgroundJobKind.Load]: 'PDF_EDITOR_BG_LOAD',
    [BackgroundJobKind.Save]: 'PDF_EDITOR_BG_SAVE',
    [BackgroundJobKind.Copy]: 'PDF_EDITOR_BG_COPY',
  };
  protected readonly endKeys: Record<BackgroundJobState, string> = {
    [BackgroundJobState.Running]: '',
    [BackgroundJobState.Done]: 'PDF_EDITOR_BG_DONE',
    [BackgroundJobState.Failed]: 'PDF_EDITOR_BG_FAILED',
    [BackgroundJobState.Cancelled]: 'PDF_EDITOR_BG_CANCELLED',
  };
  protected readonly seconds = signal(0);
  protected readonly percent = computed(() => {
    const progress = this.service.job()?.progress;
    return progress === null || progress === undefined ? null : Math.round(progress * 100);
  });

  private readonly zone = inject(NgZone);

  constructor() {
    effect(() => {
      const job = this.service.job();
      this.stopTicking?.();
      this.stopTicking = null;
      if (job?.state !== BackgroundJobState.Running) return;
      const tick = (): void => this.seconds.set(Math.floor((Date.now() - job.startedAt) / 1000));
      tick();
      // Outside the zone, so the clock does not keep the app from ever becoming stable.
      this.stopTicking = this.zone.runOutsideAngular(() => scheduleEvery(tick, TICK_MS));
    });
    inject(DestroyRef).onDestroy(() => this.stopTicking?.());
  }

  protected cancel(): void {
    this.service.cancel();
  }
}
