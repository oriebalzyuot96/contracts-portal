import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ReferencesDialog } from '../../../core/enums/editor-action.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import { AuthoritiesDialog } from './authorities-dialog.component';
import { CaptionDialog } from './caption-dialog.component';
import { CitationDialog } from './citation-dialog.component';
import { FiguresDialog } from './figures-dialog.component';
import { IndexDialog } from './index-dialog.component';
import { MarkCitationDialog } from './mark-citation-dialog.component';
import { MarkEntryDialog } from './mark-entry-dialog.component';
import { SourcesDialog } from './sources-dialog.component';
import { TocDialog } from './toc-dialog.component';

/** Whichever References dialog the session has open; both editor layouts host it. */
@Component({
  selector: 'dc-wce-references-dialogs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AuthoritiesDialog,
    CaptionDialog,
    CitationDialog,
    FiguresDialog,
    IndexDialog,
    MarkCitationDialog,
    MarkEntryDialog,
    SourcesDialog,
    TocDialog,
  ],
  templateUrl: './references-dialogs.component.html',
  styleUrl: './references-dialogs.component.scss',
})
export class ReferencesDialogs {
  protected readonly session = inject(EditorSessionService);
  protected readonly references = inject(ReferencesService);
  protected readonly Kind = ReferencesDialog;
}
