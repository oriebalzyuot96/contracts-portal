import { PdfPagesPipe } from '../../shared/helper/pdf-pages.pipe';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { PdfTextService } from '../../services/text/pdf-text.service';
import { readSavedNotes } from '../../pdf-saved-notes';
import { type SavedNote } from '../../models/saved-notes-saved-note.model';
import { extractFileName, parsePageRanges } from '../../pdf-tools';
import { type DocumentVersion } from '../../models/tools-document-version.model';
import { type OutlineEntry } from '../../models/tools-outline-entry.model';
import { PDF_DOCUMENT_TOOLS, type PdfDocumentTools } from './pdf-document-tools.token';
import { ToolsPanelTab } from '../../enums/tools-panel-tab.enum';
import { CompareVersionsPanelComponent } from '../../features/compare-versions/components/compare-versions-panel/compare-versions-panel.component';
import { CompareVersionsService } from '../../features/compare-versions/services/compare-versions/compare-versions.service';
import { FeaturePanelsService } from '../../features/editor-port/feature-panels.service';
import { FeaturePanel } from '../../enums/editor-port-feature-panel.enum';
import type { ListedNote } from '../../models/tools-panel-listed-note.model';
/**
 * Document tools beside the pages: the PDF's own bookmarks, the versions kept while editing (go
 * back to any of them), a comparison with another version (its changed words also marked on the
 * pages), extracting pages to a new file, and the sticky-note comments. Each tab is behind its
 * own feature flag.
 */
@Component({
  selector: 'dc-pdf-tools-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PdfPagesPipe, TranslateModule, MatIconModule, NgTemplateOutlet, CompareVersionsPanelComponent],
  templateUrl: './pdf-tools-panel.component.html',
  styleUrl: './pdf-tools-panel.component.scss',
  host: { '[style.--dt-top.px]': 'topOffset()' },
})
export class PdfToolsPanelComponent {
  /** Height of a bar pinned above the pages (the text toolbar), which the panel starts below. */
  readonly topOffset = input(0);
  protected readonly Tab = ToolsPanelTab;
  protected readonly context = inject(PdfEditorContext);
  protected readonly engine = inject(PdfEngine);
  protected readonly text = inject(PdfTextService);
  private readonly translate = inject(TranslateService);
  private readonly compare = inject(CompareVersionsService);
  private readonly tools = inject(PDF_DOCUMENT_TOOLS);
  /** The PDF library panels of the editor; absent where the panel is used on its own. */
  protected readonly panels = inject(FeaturePanelsService, { optional: true });
  protected readonly Panel = FeaturePanel;
  protected readonly icons: Record<ToolsPanelTab, string> = {
    bookmarks: 'bookmarks',
    versions: 'history',
    compare: 'compare',
    extract: 'file_download',
    comments: 'forum',
  };
  protected readonly tabs = computed<ToolsPanelTab[]>(() => {
    const f = this.context.features();
    return (
      [
        [ToolsPanelTab.Bookmarks, f.bookmarks],
        [ToolsPanelTab.Versions, f.versionHistory],
        [ToolsPanelTab.Compare, f.compareDocuments],
        [ToolsPanelTab.Extract, f.extractPages],
        [ToolsPanelTab.Comments, f.annotations],
      ] as const
    )
      .filter(([, on]) => on)
      .map(([tab]) => tab);
  });

  protected readonly outline = signal<OutlineEntry[] | null>(null);
  private outlineRead = 0;
  protected readonly busy = signal(false);
  protected readonly rangeError = signal(false);
  protected readonly versions = computed(() => this.context.versions());
  protected readonly defaultRange = computed(() => String(this.engine.currentPage() + 1));
  protected readonly showResolved = signal(false);
  private readonly savedNotes = signal<readonly SavedNote[]>([]);
  private savedRead = 0;
  private readonly allNotes = computed<ListedNote[]>(() => [
    ...this.savedNotes().map(saved => ({
      key: `saved-${saved.page}-${saved.index}`,
      page: saved.page,
      text: saved.text,
      resolved: saved.resolved,
      saved,
    })),
    ...this.text
      .boxes()
      .filter(box => box.kind === 'note' && box.note)
      .map(box => ({
        key: box.id,
        page: box.page,
        text: box.note!.text,
        resolved: !!box.note!.resolved,
        box,
      })),
  ]);
  protected readonly resolvedCount = computed(
    () => this.allNotes().filter(note => note.resolved).length
  );
  protected readonly notes = computed(() =>
    this.allNotes().filter(note => this.showResolved() || !note.resolved)
  );

  constructor() {
    effect(() => {
      if (this.context.toolsPanel() !== 'bookmarks') return;
      this.engine.documentRevision();
      const doc = this.engine.shownDocument();
      untracked(() => this.loadOutline(doc));
    });
    effect(() => {
      if (this.context.toolsPanel() !== 'comments') return;
      this.engine.documentRevision();
      const doc = this.engine.shownDocument();
      untracked(() => this.loadSavedNotes(doc));
    });
    effect(() =>
      this.context.compareMarks.set(
        this.context.toolsPanel() === null ? new Map() : this.compare.openDocumentMarks()
      )
    );
  }

  private loadOutline(doc: unknown): void {
    const read = ++this.outlineRead;
    this.outline.set(null);
    if (!doc) return this.outline.set([]);
    this.tools.readOutline(doc as Parameters<PdfDocumentTools['readOutline']>[0]).then(
      entries => read === this.outlineRead && this.outline.set(entries),
      () => read === this.outlineRead && this.outline.set([])
    );
  }

  private async loadSavedNotes(doc: unknown): Promise<void> {
    const read = ++this.savedRead;
    try {
      const bytes = doc
        ? await (doc as { getData(): Promise<Uint8Array> }).getData()
        : null;
      const notes = bytes ? await readSavedNotes(bytes) : [];
      if (read === this.savedRead) this.savedNotes.set(notes);
    } catch {
      if (read === this.savedRead) this.savedNotes.set([]);
    }
  }

  protected close(): void {
    this.context.toolsPanel.set(null);
    this.context.compareMarks.set(new Map());
    this.compare.reset();
  }

  protected async addBookmark(value: string): Promise<void> {
    if (this.busy()) return;
    const page = this.engine.currentPage();
    const title =
      value.trim() || this.translate.instant('PDF_EDITOR_BOOKMARK_DEFAULT', { n: page + 1 });
    this.busy.set(true);
    try {
      const done = await this.context.editPages(
        { kind: 'outline', entries: [{ title, page }] },
        true
      );
      if (done) this.loadOutline(this.engine.shownDocument());
    } finally {
      this.busy.set(false);
    }
  }

  protected reply(note: ListedNote, value: string): void {
    const reply = value.trim();
    if (!reply) return;
    const text = note.text + '\n↳ ' + reply;
    if (note.box?.note) this.text.update(note.box.id, { note: { ...note.box.note, text } });
    else if (note.saved) void this.changeSaved(note.saved, { text });
  }

  protected setResolved(note: ListedNote, resolved: boolean): void {
    if (note.box?.note) this.text.update(note.box.id, { note: { ...note.box.note, resolved } });
    else if (note.saved) void this.changeSaved(note.saved, { resolved });
  }

  protected goToNote(note: ListedNote): void {
    this.engine.goToPage(note.page);
    if (!note.box) return;
    this.text.selectedId.set(note.box.id);
    const { page, box } = note;
    requestAnimationFrame(() => this.engine.revealRect(page, box.rect));
  }

  private async changeSaved(
    saved: SavedNote,
    change: { text?: string; resolved?: boolean }
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const done = await this.context.editPages(
        { kind: 'noteState', items: [{ page: saved.page, index: saved.index, ...change }] },
        true
      );
      if (done) this.text.documentChanged();
    } finally {
      this.busy.set(false);
    }
  }

  protected time(at: Date): string {
    const today = at.toDateString() === new Date().toDateString();
    const options: Intl.DateTimeFormatOptions = today
      ? { hour: '2-digit', minute: '2-digit', second: '2-digit' }
      : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
    return new Intl.DateTimeFormat(
      this.context.lang() === 'ar' ? 'ar-u-nu-latn' : 'en-GB',
      options
    ).format(at);
  }

  protected async restore(version: DocumentVersion): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const done = await this.context.editPages(
        {
          kind: 'replace',
          bytes: version.bytes,
          label: 'PDF_EDITOR_VERSIONS_RESTORED',
          pages: version.pages,
        },
        true
      );
      if (done) this.text.documentChanged();
    } finally {
      this.busy.set(false);
    }
  }

  protected async extract(value: string): Promise<void> {
    const doc = this.engine.shownDocument();
    const pages = parsePageRanges(value, this.engine.pagesCount());
    this.rangeError.set(!pages);
    if (!pages || !doc) return;
    this.busy.set(true);
    try {
      const bytes = await this.tools.extractPages(await doc.getData(), pages);
      this.tools.saveFile(bytes, extractFileName(value));
    } finally {
      this.busy.set(false);
    }
  }
}
