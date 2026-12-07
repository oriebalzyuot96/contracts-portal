import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { ClauseLibraryService } from '../../../core/services/clause-library/clause-library.service';
import type { LibraryClause } from '../../../core/services/clause-library/models/clause-library.model';
import { foldText } from '../../../core/services/command-registry/command-search';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Button } from '../../../shared/ui/button/button.component';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { LibraryTab } from '../../../core/enums/library-tab.enum';

/** The clause library: this document's clauses to find and open, and the company library to come. */
@Component({
  selector: 'dc-wce-clause-library-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, Icon, IconButton, Segmented, TextField, TranslatePipe],
  templateUrl: './clause-library-panel.component.html',
  styleUrl: './clause-library-panel.component.scss',
})
export class ClauseLibraryPanel {
  protected readonly Tab = LibraryTab;
  protected readonly session = inject(EditorSessionService);
  protected readonly library = inject(ClauseLibraryService);
  private readonly i18n = inject(I18nService);
  protected readonly Panel = SidePanel;
  protected readonly tab = signal<LibraryTab>(LibraryTab.Document);
  protected readonly query = signal('');
  /** The company library needs the server, so its tab shows only once the service can reach it. */
  protected readonly tabs: SegmentOption<LibraryTab>[] = [
    {
      value: LibraryTab.Document,
      label: this.i18n.t('WORD_EDITOR_CLAUSE_LIBRARY_DOCUMENT'),
      testId: 'library-tab-document',
    },
    ...(this.library.isAvailable
      ? [
          {
            value: LibraryTab.Company,
            label: this.i18n.t('WORD_EDITOR_CLAUSE_LIBRARY_COMPANY'),
            testId: 'library-tab-company',
          },
        ]
      : []),
  ];
  /** The clauses of the document with their title and preview folded once for the search. */
  private readonly listed = computed(() => {
    this.session.stats();
    this.session.pageCount();
    return this.library
      .documentClauses()
      .map(c => ({ c, title: foldText(c.title), preview: foldText(c.preview) }));
  });

  protected readonly clauses = computed(() => {
    const q = foldText(this.query());
    const all = this.listed();
    return q ? all.filter(l => l.title.includes(q) || l.preview.includes(q)).map(l => l.c) : all.map(l => l.c);
  });

  protected share(c: LibraryClause): void {
    this.library.share(c);
  }
}
