import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, input, output, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ViewportService } from '../../../core/services/viewport/viewport.service';
import { scheduleAfterRender } from '../../../core/utils/render-schedule.util';
import { whooshWhileOpen } from '../../../core/utils/look-sound.util';
import { BottomSheet } from '../bottom-sheet/bottom-sheet.component';
import { Icon } from '../icon/icon.component';
import { IconButton } from '../icon-button/icon-button.component';
import { IconNameRef } from '../icon/icon-name.enum';
import { DIALOG_ICONS } from './dialog-icons';

let nextId = 0;
/** What the dialog focuses first in its body: a field (not a file picker or checkbox) or a control. */
const FIRST_FIELD = ['input:not([type="file"]):not([type="checkbox"])', 'textarea', 'button', '[tabindex="0"]'];

/**
 * Modal dialog shell: title bar with a close button, projected body, and a projected
 * `[dialog-footer]`. It takes the keyboard when it opens; Escape and the backdrop close it.
 * On phones it opens as a bottom sheet.
 */
@Component({
  selector: 'dc-wce-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Icon, IconButton, NgTemplateOutlet],
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.scss',
})
export class Dialog {
  readonly heading = input.required<string>();
  readonly closeLabel = input.required<string>();
  readonly testId = input<string | null>(null);
  readonly width = input(500);
  /** As a phone sheet, open at full height. */
  readonly full = input(false);
  /** The glyph before the title; by default the one this dialog's test id is known by. */
  readonly icon = input<IconNameRef | null>(null);
  readonly closed = output<void>();
  protected readonly leadIcon = computed(() => this.icon() ?? DIALOG_ICONS[this.testId() ?? ''] ?? null);
  protected readonly phone = inject(ViewportService).phone;
  protected readonly titleId = `dlg-${nextId++}`;
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');

  constructor() {
    whooshWhileOpen();
    scheduleAfterRender(inject(Injector), () => {
      const box = this.box()?.nativeElement;
      if (!box) return;
      // A plain selector list (no :is) so every engine, jsdom included, accepts it.
      const first = box.querySelector<HTMLElement>(FIRST_FIELD.map((s) => `.wce-body ${s}`).join(', '));
      (first ?? box).focus();
    });
  }
}
