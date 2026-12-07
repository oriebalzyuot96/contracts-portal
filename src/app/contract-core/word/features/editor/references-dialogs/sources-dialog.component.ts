import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import { TranslationKey } from '../../../core/i18n/translation-key';
import {
  CitationStyle,
  formatCitation,
  newSource,
  Source,
  SOURCE_KINDS,
  SourceKind,
  sourceTag,
} from '../../../engine/bibliography';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { SourceTextKey } from '../../../core/enums/source-text-key.enum';

const KIND_LABELS: Record<SourceKind, TranslationKey> = {
  book: 'WORD_EDITOR_SOURCE_BOOK',
  law: 'WORD_EDITOR_SOURCE_LAW',
  article: 'WORD_EDITOR_SOURCE_ARTICLE',
  website: 'WORD_EDITOR_SOURCE_WEBSITE',
  report: 'WORD_EDITOR_SOURCE_REPORT',
};

/** Word's Manage Sources: the document's sources, edited here and saved into its bibliography part. */
@Component({
  selector: 'dc-wce-sources-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, IconButton, Segmented, TextField, TranslatePipe],
  templateUrl: './sources-dialog.component.html',
  styleUrls: ['../insert-dialogs/insert-dialogs.scss', './sources-dialog.component.scss'],
})
export class SourcesDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly references = inject(ReferencesService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  protected readonly list = signal<Source[]>(
    (this.session.doc?.sources ?? []).map(s => ({ ...s }))
  );
  protected readonly current = signal(0);
  protected readonly style = signal<CitationStyle>(
    this.session.doc?.citationStyle ?? CitationStyle.Apa
  );
  protected readonly source = computed(() => this.list()[this.current()] ?? null);
  private readonly cited = new Set(this.session.editor?.citedTags() ?? []);

  protected readonly kindOptions = SOURCE_KINDS.map(k => ({
    value: k,
    label: this.t(KIND_LABELS[k]),
    testId: 'source-kind-' + k,
  }));
  protected readonly langOptions: SegmentOption<'ar' | 'en'>[] = [
    { value: 'ar', label: 'العربية', lang: 'ar', testId: 'source-lang-ar' },
    { value: 'en', label: 'English', lang: 'en', testId: 'source-lang-en' },
  ];
  protected readonly styleOptions: SegmentOption<CitationStyle>[] = [
    { value: CitationStyle.Apa, label: 'APA', testId: 'sources-style-apa' },
    {
      value: CitationStyle.Arabic,
      label: this.t('WORD_EDITOR_CITATION_STYLE_ARABIC'),
      testId: 'sources-style-arabic',
    },
    { value: CitationStyle.Mla, label: 'MLA', testId: 'sources-style-mla' },
    { value: CitationStyle.Chicago, label: 'Chicago', testId: 'sources-style-chicago' },
  ];
  protected readonly preview = computed(() => {
    const s = this.source();
    return s ? formatCitation(s, this.style()) : '';
  });
  /** The fields each kind of source asks for, as Word's Create Source does. */
  protected readonly fields = computed<
    { key: SourceTextKey; label: TranslationKey; ltr?: boolean }[]
  >(() => {
    const kind = this.source()?.kind ?? 'book';
    const out: { key: SourceTextKey; label: TranslationKey; ltr?: boolean }[] = [
      {
        key: SourceTextKey.Author,
        label:
          kind === SourceKind.Law ? 'WORD_EDITOR_SOURCE_AUTHORITY' : 'WORD_EDITOR_SOURCE_AUTHOR',
      },
      { key: SourceTextKey.Title, label: 'WORD_EDITOR_SOURCE_TITLE' },
      { key: SourceTextKey.Year, label: 'WORD_EDITOR_SOURCE_YEAR' },
    ];
    if (kind === SourceKind.Law || kind === SourceKind.Report)
      out.push({ key: SourceTextKey.Number, label: 'WORD_EDITOR_SOURCE_NUMBER' });
    if (kind === SourceKind.Article)
      out.push({ key: SourceTextKey.Journal, label: 'WORD_EDITOR_SOURCE_JOURNAL' });
    if (kind !== SourceKind.Website)
      out.push(
        { key: SourceTextKey.Publisher, label: 'WORD_EDITOR_SOURCE_PUBLISHER' },
        { key: SourceTextKey.City, label: 'WORD_EDITOR_SOURCE_CITY' }
      );
    out.push({ key: SourceTextKey.Url, label: 'WORD_EDITOR_SOURCE_URL', ltr: true });
    return out;
  });

  protected kindLabel(k: SourceKind): string {
    return this.t(KIND_LABELS[k]);
  }

  protected isCited(s: Source): boolean {
    return this.cited.has(s.tag);
  }

  protected add() {
    this.list.update(l => [...l, newSource(SourceKind.Book, this.session.fmt().rtl ? 'ar' : 'en')]);
    this.current.set(this.list().length - 1);
  }

  protected remove(i: number) {
    if (this.isCited(this.list()[i])) return;
    this.list.update(l => l.filter((_, k) => k !== i));
    this.current.set(Math.max(0, Math.min(this.current(), this.list().length - 1)));
  }

  protected edit<K extends keyof Source>(key: K, value: Source[K]) {
    const i = this.current();
    this.list.update(l => l.map((s, k) => (k === i ? { ...s, [key]: value } : s)));
  }

  protected value(key: SourceTextKey): string {
    return this.source()?.[key] ?? '';
  }

  protected save() {
    const taken: string[] = [];
    const out = this.list()
      .filter(s => s.title.trim() || s.author.trim() || this.isCited(s))
      .map(s => {
        const tag =
          s.tag ||
          sourceTag(s, [
            ...taken,
            ...this.list()
              .map(x => x.tag)
              .filter(Boolean),
          ]);
        taken.push(tag);
        return { ...s, tag };
      });
    this.references.saveSources(out, this.style());
    this.closed.emit();
  }
}
