import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import {
  PartNameSource,
  sanitizeFileName,
  type SplitResult,
} from '@contract-core/pdf-library/split';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { SplitBlockReason } from '../../../../enums/split-bookmarks-split-block-reason.enum';
import { SplitStage } from '../../../../enums/split-bookmarks-split-stage.enum';
import { SPLIT_LIBRARY } from '../../split-library.adapter';
import type {
  SplitPartPreview,
  SplitProgress,
  SplitSettings,
  SplitSkippedPreview,
  SplitSourceFacts,
  ZipEntry,
} from '../../../../types/split-bookmarks.types';
import { SPLIT_ZIP_SAVER } from '../../zip-delivery';

const FRONT_MATTER_KEY = 'PDF_EDITOR_SPLIT_FRONT_MATTER';
const BUSY: readonly SplitStage[] = [
  SplitStage.Checking,
  SplitStage.Analysing,
  SplitStage.Saving,
  SplitStage.Zipping,
];

/**
 * Splitting the open document at its bookmarks: whether it has any (the launcher offers the tool
 * only then), the parts for a level and naming, and downloading them one by one or together as a
 * ZIP file. Long work reports progress and can be stopped; the open document is never changed.
 */
@Injectable()
export class SplitBookmarksService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly library = inject(SPLIT_LIBRARY);
  private readonly saveZip = inject(SPLIT_ZIP_SAVER);
  private readonly translate = inject(TranslateService);
  /** Bumped by every new piece of work and by cancel; work that finds it changed is dropped. */
  private run = 0;
  private probeRun = 0;
  private latestProbe: Promise<void> = Promise.resolve();
  private readonly result = signal<SplitResult | null>(null);

  readonly facts = signal<SplitSourceFacts | null>(null);
  readonly settings = signal<SplitSettings>({ level: 1, nameFrom: PartNameSource.Title });
  readonly stage = signal<SplitStage>(SplitStage.Checking);
  readonly progress = signal<SplitProgress | null>(null);
  /** The file name of the part downloaded last. */
  readonly lastFile = signal('');

  /** The document has bookmarks and can be split. */
  readonly available = computed(() => {
    const facts = this.facts();
    return !!facts && !facts.blocked && facts.depth > 0;
  });
  readonly blockedReason = computed<SplitBlockReason | null>(() => this.facts()?.blocked ?? null);
  readonly levels = computed(() =>
    Array.from({ length: this.facts()?.depth ?? 0 }, (_, index) => index + 1)
  );
  readonly parts = computed<SplitPartPreview[]>(() =>
    (this.result()?.parts ?? []).map((part, index) => ({
      index,
      fileName: part.fileName,
      title: part.title,
      sharedTitles: part.titles.slice(1),
      firstPage: part.firstPage + 1,
      lastPage: part.lastPage + 1,
      frontMatter: part.frontMatter,
    }))
  );
  readonly skipped = computed<SplitSkippedPreview[]>(() =>
    (this.result()?.skipped ?? []).map(skip => ({ title: skip.title, reason: skip.reason }))
  );
  readonly busy = computed(() => BUSY.includes(this.stage()));
  readonly canDownload = computed(() => this.parts().length > 0 && !this.busy());
  readonly zipName = computed(
    () => `${sanitizeFileName(this.host.fileName().replace(/\.pdf$/i, ''), 'document')}-parts.zip`
  );

  constructor() {
    effect(() => {
      this.host.pagesCount();
      this.host.fileName();
      this.host.documentRevision();
      untracked(() => void this.probe());
    });
  }

  /** Reads whether the open document has bookmarks (and how deep they go). */
  probe(): Promise<void> {
    const reading = this.readFacts(++this.probeRun);
    this.latestProbe = reading;
    return reading;
  }

  /** Resolves once the latest reading of the document, however many were started, is in. */
  private async probed(): Promise<void> {
    let reading: Promise<void>;
    do {
      reading = this.latestProbe;
      await reading;
    } while (reading !== this.latestProbe);
  }

  private async readFacts(run: number): Promise<void> {
    let facts: SplitSourceFacts | null;
    try {
      const bytes = await this.host.documentBytes();
      facts = bytes ? await this.library.inspect(bytes) : null;
    } catch {
      facts = { pageCount: 0, depth: 0, blocked: SplitBlockReason.Unreadable, signed: false };
    }
    if (run !== this.probeRun) return;
    this.facts.set(facts);
    const depth = Math.max(1, facts?.depth ?? 1);
    if (this.settings().level > depth) this.settings.update(s => ({ ...s, level: depth }));
  }

  /** Starts the panel's work: reads the bookmarks, then works out the parts. */
  async open(): Promise<void> {
    const run = ++this.run;
    this.result.set(null);
    this.progress.set(null);
    this.stage.set(SplitStage.Checking);
    void this.probe();
    await this.probed();
    if (run !== this.run) return;
    if (!this.available()) {
      this.stage.set(SplitStage.Unavailable);
      return;
    }
    await this.analyse(run);
  }

  patch(change: Partial<SplitSettings>): void {
    const depth = Math.max(1, this.facts()?.depth ?? 1);
    this.settings.update(current => {
      const next = { ...current, ...change };
      const level = Number.isFinite(next.level) ? Math.floor(next.level) : 1;
      return { ...next, level: Math.min(depth, Math.max(1, level)) };
    });
    if (this.available()) void this.analyse(++this.run);
  }

  /** Works out the parts again after a stop or a failure. */
  retry(): void {
    if (this.available()) void this.analyse(++this.run);
    else void this.open();
  }

  async downloadPart(index: number): Promise<boolean> {
    const part = this.result()?.parts[index];
    if (!part || this.busy()) return false;
    const run = ++this.run;
    this.stage.set(SplitStage.Saving);
    this.progress.set({ value: 0, max: 1 });
    try {
      const bytes = await this.library.save(part);
      if (run !== this.run) return false;
      this.host.saveFile(bytes, part.fileName);
      this.lastFile.set(part.fileName);
      this.finish(SplitStage.PartDone);
      return true;
    } catch {
      if (run === this.run) this.finish(SplitStage.Failed);
      return false;
    }
  }

  /** Writes every part and downloads them together as one ZIP file. */
  async downloadAll(): Promise<boolean> {
    const parts = this.result()?.parts ?? [];
    if (!parts.length || this.busy()) return false;
    const run = ++this.run;
    this.stage.set(SplitStage.Saving);
    try {
      const entries: ZipEntry[] = [];
      for (const [index, part] of parts.entries()) {
        this.progress.set({ value: index, max: parts.length });
        await yieldToUi();
        if (run !== this.run) return false;
        entries.push({ name: part.fileName, bytes: await this.library.save(part) });
      }
      if (run !== this.run) return false;
      this.stage.set(SplitStage.Zipping);
      this.progress.set({ value: 0, max: 100 });
      const zip = await this.library.zip(entries, share => {
        if (run === this.run) this.progress.set({ value: Math.round(share * 100), max: 100 });
      });
      if (run !== this.run) return false;
      this.saveZip(zip, this.zipName());
      this.finish(SplitStage.ZipDone);
      return true;
    } catch {
      if (run === this.run) this.finish(SplitStage.Failed);
      return false;
    }
  }

  /** Stops the work under way; whatever it would have produced is dropped. */
  cancel(): void {
    if (!this.busy()) return;
    this.run++;
    this.finish(SplitStage.Cancelled);
  }

  private async analyse(run: number): Promise<void> {
    this.result.set(null);
    this.progress.set(null);
    this.stage.set(SplitStage.Analysing);
    try {
      await yieldToUi();
      if (run !== this.run) return;
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const result = await this.library.split(bytes, {
        ...this.settings(),
        frontMatterName: this.translate.instant(FRONT_MATTER_KEY),
      });
      if (run !== this.run) return;
      this.result.set(result);
      this.stage.set(SplitStage.Ready);
    } catch {
      if (run === this.run) this.finish(SplitStage.Failed);
    }
  }

  private finish(stage: SplitStage): void {
    this.progress.set(null);
    this.stage.set(stage);
  }
}
