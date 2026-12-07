import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  untracked,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { DialogFocus } from '../../../editor-port/dialog-focus';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { injectIsRtl } from '../../../safety-shared/feature-direction';
import {
  FILLABLE_FAILURE_KEYS,
  FILLABLE_KIND_KEYS,
  FILLABLE_WARNING_KEYS,
} from '../../../../constants/fillable-export.constants';
import { FillableKind } from '../../../../enums/fillable-export-fillable-kind.enum';
import { FillableExportService } from '../../services/fillable-export/fillable-export.service';

/**
 * The fillable export: what will be written as real PDF form fields, what cannot be, and the
 * download of the fillable copy.
 */
@Component({
  selector: 'dc-pdf-fillable-export',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './fillable-export-dialog.component.html',
  styleUrl: './fillable-export-dialog.component.scss',
})
export class FillableExportDialogComponent {
  protected readonly fillable = inject(FillableExportService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly focus = new DialogFocus();

  protected readonly rtl = injectIsRtl();
  protected readonly kindKeys = FILLABLE_KIND_KEYS;
  protected readonly warningKeys = FILLABLE_WARNING_KEYS;
  protected readonly kindIcons: Record<FillableKind, string> = {
    [FillableKind.Text]: 'text_fields',
    [FillableKind.Date]: 'event',
    [FillableKind.Checkbox]: 'check_box',
    [FillableKind.RadioGroup]: 'radio_button_checked',
    [FillableKind.Dropdown]: 'arrow_drop_down_circle',
    [FillableKind.Signature]: 'draw',
    [FillableKind.Initials]: 'gesture',
  };

  protected readonly working = computed(() => this.fillable.status() === TaskStatus.Working);
  protected readonly failureKey = computed(() => {
    const failure = this.fillable.failure();
    return failure ? FILLABLE_FAILURE_KEYS[failure] : null;
  });

  constructor() {
    effect(() => {
      if (this.fillable.isOpen()) {
        afterNextRender(() => this.focus.enter(this.element.querySelector<HTMLElement>('h2')), {
          injector: this.injector,
        });
      } else {
        untracked(() => this.focus.leave());
      }
    });
  }

  protected close(): void {
    this.fillable.close();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    this.focus.trap(event, event.currentTarget as HTMLElement);
  }
}
