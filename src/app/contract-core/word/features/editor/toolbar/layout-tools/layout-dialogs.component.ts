import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { EditorSessionService } from '../../../../core/services/editor-session/editor-session.service';
import { LayoutToolsService } from '../../../../core/services/layout-tools/layout-tools.service';
import { ColumnsDialog } from '../../columns-dialog/columns-dialog.component';
import { HyphenationDialog } from '../../hyphenation-dialog/hyphenation-dialog.component';
import { LayoutBoxes } from './layout-boxes.component';

/** The Layout tools' boxes and dialogs, shown while the toolbar group that opens them may be folded away. */
@Component({
  selector: 'dc-wce-layout-dialogs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ColumnsDialog, HyphenationDialog, LayoutBoxes],
  templateUrl: './layout-dialogs.component.html',
  styleUrl: './layout-dialogs.component.scss',
})
export class LayoutDialogs {
  protected readonly layout = inject(LayoutToolsService);
  protected readonly session = inject(EditorSessionService);
}
