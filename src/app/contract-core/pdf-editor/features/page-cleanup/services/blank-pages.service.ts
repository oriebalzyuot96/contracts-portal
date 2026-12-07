import { computed, inject, Injectable, signal } from '@angular/core';
import { isBlankInk } from '@contract-core/pdf-library/tools/page-ink-rules';
import { DEFAULT_TOLERANCE } from '@contract-core/pdf-library/constants/tools-3.constants';
import { type PageInk } from '@contract-core/pdf-library/models/tools-page-ink.model';
import { yieldToUi } from '../../editor-port/event-loop.util';
import { FeaturePanelsService } from '../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../editor-port/pdf-feature-host.token';
import { BlankScanStatus } from '../../../enums/page-cleanup-blank-scan-status.enum';
import { PAGE_EDIT_PORT } from '../../../constants/page-cleanup-6.constants';
import { BLANK_SCAN_CHUNK } from '../../../constants/page-cleanup-7.constants';
import type { BlankCandidate } from '../../../models/page-cleanup-blank-candidate.model';

/**
 * Finds the blank pages of the open document in chunks (with progress) and removes the ones
 * ticked as a single change.
 */
@Injectable()
export class BlankPagesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly port = inject(PAGE_EDIT_PORT);
  private readonly panels = inject(FeaturePanelsService);
  private run = 0;

  readonly status = signal(BlankScanStatus.Idle);
  readonly progress = signal(0);
  readonly ignoreHeadersFooters = signal(false);
  readonly tolerance = signal(DEFAULT_TOLERANCE);
  private readonly inks = signal<readonly PageInk[]>([]);
  private readonly fieldCounts = signal<ReadonlyMap<number, number>>(new Map());
  private readonly unticked = signal<ReadonlySet<number>>(new Set());

  readonly candidates = computed<BlankCandidate[]>(() => {
    const options = {
      ignoreHeadersFooters: this.ignoreHeadersFooters(),
      tolerance: this.tolerance(),
    };
    return this.inks()
      .filter(ink => isBlankInk(ink, options))
      .map(ink => ({ page: ink.index, fields: this.fieldCounts().get(ink.index) ?? 0 }));
  });
  readonly selected = computed(() =>
    this.candidates()
      .filter(candidate => !candidate.fields && !this.unticked().has(candidate.page))
      .map(candidate => candidate.page)
  );
  /** Every page of the document is ticked: one page has to stay. */
  readonly removesEverything = computed(
    () => this.selected().length > 0 && this.selected().length >= this.host.pagesCount()
  );
  readonly canRemove = computed(
    () =>
      this.status() === BlankScanStatus.Ready &&
      this.selected().length > 0 &&
      !this.removesEverything()
  );

  isTicked(page: number): boolean {
    return this.selected().includes(page);
  }

  toggle(page: number): void {
    const candidate = this.candidates().find(item => item.page === page);
    if (!candidate || candidate.fields) return;
    this.unticked.update(current => {
      const next = new Set(current);
      if (!next.delete(page)) next.add(page);
      return next;
    });
  }

  tickAll(ticked: boolean): void {
    this.unticked.set(ticked ? new Set() : new Set(this.candidates().map(item => item.page)));
  }

  setOptions(change: { ignoreHeadersFooters?: boolean; tolerance?: number }): void {
    if (change.ignoreHeadersFooters !== undefined)
      this.ignoreHeadersFooters.set(change.ignoreHeadersFooters);
    if (change.tolerance !== undefined) this.tolerance.set(change.tolerance);
    this.unticked.set(new Set());
  }

  /** Reads every page of the document for what it shows. */
  async start(): Promise<void> {
    const run = ++this.run;
    this.inks.set([]);
    this.unticked.set(new Set());
    this.progress.set(0);
    this.status.set(BlankScanStatus.Scanning);
    const counts = new Map<number, number>();
    for (const field of this.port.fields()) counts.set(field.page, (counts.get(field.page) ?? 0) + 1);
    this.fieldCounts.set(counts);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const { sharedPdfWorker } = await import('@contract-core/pdf-library');
      const total = this.host.pagesCount();
      const found: PageInk[] = [];
      for (let start = 0; start < total; start += BLANK_SCAN_CHUNK) {
        const pages = Array.from(
          { length: Math.min(BLANK_SCAN_CHUNK, total - start) },
          (_, offset) => start + offset
        );
        found.push(...(await sharedPdfWorker().pageInk(bytes, pages)));
        if (run !== this.run) return;
        this.progress.set(Math.min(1, (start + pages.length) / total));
        await yieldToUi();
        if (run !== this.run) return;
      }
      this.inks.set(found);
      this.status.set(BlankScanStatus.Ready);
    } catch {
      if (run === this.run) this.status.set(BlankScanStatus.Failed);
    }
  }

  /** Stops a search in progress; its answer is dropped. */
  cancel(): void {
    this.run++;
    if (this.status() === BlankScanStatus.Scanning) this.status.set(BlankScanStatus.Idle);
  }

  /** Removes the ticked pages as one change and closes the dialog when it worked. */
  async remove(): Promise<boolean> {
    if (!this.canRemove()) return false;
    const pages = [...this.selected()].sort((a, b) => a - b);
    this.status.set(BlankScanStatus.Removing);
    const done = await this.port.applyEdit({ kind: 'removeBlank', pages });
    if (done) this.panels.close();
    else this.status.set(BlankScanStatus.Failed);
    return done;
  }
}
