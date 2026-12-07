import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ReferencesDialog } from '../../../core/enums/editor-action.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import { CitationStyle, formatCitation } from '../../../engine/bibliography';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';

/** Word's Insert Citation: a source from the document's list, in the chosen citation style. */
@Component({
  selector: 'dc-wce-citation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Segmented, TranslatePipe],
  styleUrl: '../insert-dialogs/insert-dialogs.scss',
  templateUrl: './citation-dialog.component.html',
})
export class CitationDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly references = inject(ReferencesService);
  private readonly i18n = inject(I18nService);
  protected readonly sources = this.session.doc?.sources ?? [];
  protected readonly tag = signal(this.sources[0]?.tag ?? '');
  protected readonly style = signal<CitationStyle>(
    this.session.doc?.citationStyle ?? CitationStyle.Apa
  );
  protected readonly styleOptions: SegmentOption<CitationStyle>[] = [
    { value: CitationStyle.Apa, label: 'APA', testId: 'citation-style-apa' },
    {
      value: CitationStyle.Arabic,
      label: this.i18n.t('WORD_EDITOR_CITATION_STYLE_ARABIC'),
      testId: 'citation-style-arabic',
    },
    { value: CitationStyle.Mla, label: 'MLA', testId: 'citation-style-mla' },
    { value: CitationStyle.Chicago, label: 'Chicago', testId: 'citation-style-chicago' },
  ];
  protected readonly preview = (s: (typeof this.sources)[number]) =>
    formatCitation(s, this.style());
  protected readonly chosen = computed(() => this.sources.find(s => s.tag === this.tag()));

  protected manage() {
    this.session.referencesDialog.set(ReferencesDialog.Sources);
  }

  protected apply() {
    if (!this.chosen()) return;
    if (this.style() !== this.session.doc?.citationStyle)
      this.references.saveSources(this.sources, this.style());
    this.references.insertCitation(this.tag());
    this.closed.emit();
  }
}
