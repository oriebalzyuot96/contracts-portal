import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { StepDirection } from '../../../core/enums/editor-action.enum';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { CompareDocumentsService } from '../../../core/services/compare-documents/compare-documents.service';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ReviewService } from '../../../core/services/review/review.service';
import { RevisionLabelPipe } from '../../../shared/pipes/revision-label.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

/** Reviewer name, the tracking switch and the list of tracked changes. Comments have their own panel. */
@Component({
  selector: 'dc-wce-review-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, Icon, IconButton, TextField, TranslatePipe, RevisionLabelPipe],
  templateUrl: './review-panel.component.html',
  styleUrl: './review-panel.component.scss',
})
export class ReviewPanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly review = inject(ReviewService);
  protected readonly commands = inject(EditorCommandsService);
  protected readonly compareDocs = inject(CompareDocumentsService);
  private readonly i18n = inject(I18nService);
  protected readonly Panel = SidePanel;
  protected readonly Step = StepDirection;

  protected setAuthor(name: string) {
    this.session.addUser(name.trim() || this.i18n.t('WORD_EDITOR_USER_SAMPLE_EDITOR'));
  }
}
