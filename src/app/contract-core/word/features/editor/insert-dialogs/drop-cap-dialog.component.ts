import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { DropCapMode, MAX_DROP_LINES, NO_DROP_CAP } from '../../../engine/insert-blocks';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

const TWIPS_PER_CM = 567;
const MAX_DISTANCE_CM = 5;

/** Word's Drop Cap: none, dropped into the text or in the margin, the lines to drop and the distance from the text. */
@Component({
  selector: 'dc-wce-drop-cap-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Segmented, TextField, TranslatePipe],
  templateUrl: './drop-cap-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class DropCapDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly initial = this.session.editor?.dropCapAt() ?? NO_DROP_CAP;
  protected readonly mode = signal<DropCapMode>(this.initial.mode);
  protected readonly lines = signal(this.initial.lines);
  protected readonly distance = signal(
    Math.round((this.initial.distance / TWIPS_PER_CM) * 100) / 100
  );
  protected readonly maxLines = MAX_DROP_LINES;
  protected readonly maxDistance = MAX_DISTANCE_CM;

  protected readonly modeOptions: SegmentOption<DropCapMode>[] = [
    {
      value: DropCapMode.None,
      label: this.t('WORD_EDITOR_DROP_CAP_NONE'),
      testId: 'drop-cap-none',
    },
    {
      value: DropCapMode.Drop,
      label: this.t('WORD_EDITOR_DROP_CAP_DROPPED'),
      testId: 'drop-cap-dropped',
    },
    {
      value: DropCapMode.Margin,
      label: this.t('WORD_EDITOR_DROP_CAP_MARGIN'),
      testId: 'drop-cap-margin',
    },
  ];

  protected setLines(text: string) {
    this.lines.set(Math.min(MAX_DROP_LINES, Math.max(1, Math.round(parseFloat(text) || 1))));
  }
  protected setDistance(text: string) {
    this.distance.set(Math.min(MAX_DISTANCE_CM, Math.max(0, parseFloat(text) || 0)));
  }

  protected apply(): void {
    const done = this.commands.applyDropCap({
      mode: this.mode(),
      lines: this.lines(),
      distance: Math.round(this.distance() * TWIPS_PER_CM),
    });
    if (done || this.mode() === DropCapMode.None) this.closed.emit();
  }
}
