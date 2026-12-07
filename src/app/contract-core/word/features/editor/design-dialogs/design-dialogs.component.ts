import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { InsertDialog } from '../../../core/enums/editor-action.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FillEffectsDialog } from './fill-effects-dialog.component';
import { ImproveDialog } from './improve-dialog.component';
import { PageBordersDialog } from './page-borders-dialog.component';
import { ParagraphSpacingDialog } from './paragraph-spacing-dialog.component';
import { StyleSetDialog } from './style-set-dialog.component';

/** Whichever dialog of the Design tools the session has open. */
@Component({
  selector: 'dc-wce-design-dialogs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FillEffectsDialog, ImproveDialog, PageBordersDialog, ParagraphSpacingDialog, StyleSetDialog],
  templateUrl: './design-dialogs.component.html',
  styleUrl: './design-dialogs.component.scss',
})
export class DesignDialogs {
  readonly closed = output<void>();
  protected readonly session = inject(EditorSessionService);
  protected readonly Kind = InsertDialog;
}
