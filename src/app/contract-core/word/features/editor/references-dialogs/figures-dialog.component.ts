import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import { CAPTION_LABELS } from '../../../engine/references';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';

/** Word's Insert Table of Figures: the caption label whose captions it lists. */
@Component({
  selector: 'dc-wce-figures-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TranslatePipe],
  styleUrl: '../insert-dialogs/insert-dialogs.scss',
  templateUrl: './figures-dialog.component.html',
})
export class FiguresDialog {
  readonly closed = output<void>();
  private readonly references = inject(ReferencesService);
  private readonly used = inject(EditorSessionService).editor?.captionLabels() ?? [];
  protected readonly labels = [...new Set([...this.used, ...CAPTION_LABELS])].map(l => ({
    value: l,
    label: l,
    testId: 'figures-label-' + l,
  }));
  protected readonly label = signal(this.used[0] ?? 'Figure');

  protected apply() {
    this.references.insertTableOfFigures(this.label());
    this.closed.emit();
  }
}
