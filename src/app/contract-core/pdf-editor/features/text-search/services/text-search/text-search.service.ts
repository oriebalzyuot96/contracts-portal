import { computed, inject, Injectable, signal } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { extractText, toViewSpace } from '@contract-core/pdf-library/content';
import { EMPTY_FIND } from '../../../../constants/find.constants';
import { PdfFindState } from '../../../../enums/find-pdf-find-state.enum';
import { type PdfFindOptions } from '../../../../models/find-pdf-find-options.model';
import { type PdfFindStatus } from '../../../../models/find-pdf-find-status.model';
import { type PdfPageMatches } from '../../../../models/find-pdf-page-matches.model';
import { PdfTextService } from '../../../../services/text/pdf-text.service';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import type { FallbackTextRun, PdfPageSize } from '../../../../types/pdf-feature-host.types';
import { searchFallbackRuns, searchPage, toSearchablePage } from '../../page-search';
import { hitRedactions } from '../../hit-redaction.util';
import { pageSearchOrder } from '../../page-search-order';
import {
  PDF_SEARCH_HUGE_PAGE_THRESHOLD,
  PDF_SEARCH_SLICE_MS_HUGE,
  PDF_SEARCH_SLICE_MS_NORMAL,
} from '../../../../../shared/doc-scale.constants';
import type {
  PdfSearchRequest,
  PdfSearchSource,
  SearchablePage,
  SearchHit,
  SearchOptions,
  CoveredArea,
} from '../../../../types/text-search.types';

const FINGERPRINT_SAMPLES = 64;
const FALLBACK_PAGE: PdfPageSize = { width: 595, height: 842 };

function fingerprint(bytes: Uint8Array): string {
  const step = Math.max(1, Math.floor(bytes.length / FINGERPRINT_SAMPLES));
  let sum = 0;
  for (let index = 0; index < bytes.length; index += step) sum = (sum * 31 + bytes[index]) >>> 0;
  return `${bytes.length}:${sum}`;
}

/**
 * Search over the open PDF's text as the PDF library extracts it: Arabic matched the way it is
 * typed, whole-word and match-case options, a count, next and previous, and quads to highlight.
 * A page the library cannot read is searched through the viewer's own text instead. It has the
 * shape the editor's search bar reads, so it can stand behind the bar.
 */
@Injectable()
export class TextSearchService implements PdfSearchSource {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly text = inject(PdfTextService, { optional: true });
  private runId = 0;
  private document: Promise<PdfDocument | null> = Promise.resolve(null);
  private documentKey = '';
  private readonly pages = new Map<number, SearchablePage | null>();

  readonly find = signal<PdfFindStatus>(EMPTY_FIND);
  readonly findOptions = signal<PdfFindOptions>({
    caseSensitive: false,
    entireWord: false,
    matchDiacritics: false,
  });
  readonly findProgress = signal(0);
  readonly currentPage = this.host.currentPage;
  readonly hits = signal<readonly SearchHit[]>([]);
  /** Pages searched through the viewer because the library could not read them. */
  readonly fallbackPages = signal<readonly number[]>([]);
  /** How the last copy went: true copied, false refused, null nothing copied yet. */
  readonly copied = signal<boolean | null>(null);

  readonly pageMatches = computed<PdfPageMatches[]>(() => {
    const counts = new Map<number, number>();
    for (const hit of this.hits()) counts.set(hit.page, (counts.get(hit.page) ?? 0) + 1);
    return [...counts].map(([page, count]) => ({ page, count }));
  });
  readonly currentHit = computed<SearchHit | null>(
    () => this.hits()[this.find().current - 1] ?? null
  );

  search(query: string, options: PdfSearchRequest = {}): void {
    const text = query.trim();
    if (!text) return this.clearSearch();
    if (options.again && text === this.find().query && this.hits().length) {
      return this.step(options.previous ?? false);
    }
    const keepAt = options.refresh && text === this.find().query ? this.find().current : 0;
    void this.run(text, keepAt);
  }

  clearSearch(): void {
    this.redacted.set(null);
    this.runId++;
    this.find.set(EMPTY_FIND);
    this.hits.set([]);
    this.findProgress.set(0);
    this.fallbackPages.set([]);
    this.copied.set(null);
  }

  goToPage(pageIndex: number): void {
    this.host.goToPage(pageIndex);
  }

  private step(previous: boolean): void {
    const total = this.hits().length;
    const from = this.find().current;
    const next = previous ? (from <= 1 ? total : from - 1) : from >= total ? 1 : from + 1;
    const wrapped = previous ? next > from : next < from;
    this.find.update(status => ({
      ...status,
      current: next,
      state: wrapped ? PdfFindState.Wrapped : PdfFindState.Found,
    }));
    this.reveal();
  }

  private reveal(): void {
    const hit = this.currentHit();
    const box = hit?.boxes[0];
    if (!hit || !box) return;
    const size = this.host.pageSize(hit.page) ?? FALLBACK_PAGE;
    this.host.revealArea(hit.page, {
      x: box.left * size.width,
      y: box.top * size.height,
      width: box.width * size.width,
      height: box.height * size.height,
    });
  }

  private searchOptions(): SearchOptions {
    const options = this.findOptions();
    return {
      matchCase: options.caseSensitive,
      wholeWord: options.entireWord,
      matchDiacritics: options.matchDiacritics,
    };
  }

  /** The open document read by the library; null when it cannot be (every page falls back). */
  private async load(): Promise<PdfDocument | null> {
    const bytes = await this.host.documentBytes();
    if (!bytes) return null;
    const key = fingerprint(bytes);
    if (key === this.documentKey) return this.document;
    this.documentKey = key;
    this.pages.clear();
    this.document = PdfDocument.load(bytes, { updateMetadata: false }).catch(() => null);
    return this.document;
  }

  /** A page's text from the library, read once; null when the library cannot read the page. */
  private pageText(doc: PdfDocument | null, pageIndex: number): SearchablePage | null {
    if (!doc || pageIndex >= doc.getPageCount()) return null;
    if (this.pages.has(pageIndex)) return this.pages.get(pageIndex) ?? null;
    let found: SearchablePage | null = null;
    try {
      const page = doc.getPage(pageIndex);
      found = toSearchablePage(extractText(page), point => toViewSpace(page, point));
    } catch {
      found = null;
    }
    this.pages.set(pageIndex, found);
    return found;
  }

  /**
   * Searches every page. With `keepAt` (a refresh after the text changed) the count keeps that
   * place, clamped to the new total, and the view stays where it is.
   */
  private async run(query: string, keepAt = 0): Promise<void> {
    const run = ++this.runId;
    this.hits.set([]);
    this.fallbackPages.set([]);
    this.findProgress.set(0);
    this.copied.set(null);
    this.find.set({ query, current: 0, total: 0, state: PdfFindState.Pending });
    const doc = await this.load();
    if (run !== this.runId) return;
    const options = this.searchOptions();
    const pageCount = Math.max(this.host.pagesCount(), doc?.getPageCount() ?? 0);
    const sliceMs =
      pageCount > PDF_SEARCH_HUGE_PAGE_THRESHOLD
        ? PDF_SEARCH_SLICE_MS_HUGE
        : PDF_SEARCH_SLICE_MS_NORMAL;
    const searchOrder = pageSearchOrder(pageCount, this.host.currentPage());
    const covers = this.coveredText();
    const boxRuns = this.editedText();
    const hits: SearchHit[] = [];
    const fallback: number[] = [];
    let sliceStart = performance.now();
    let revealFirst = !keepAt;
    let scanned = 0;
    const shown = (found: readonly SearchHit[]): SearchHit[] =>
      covers.length ? found.filter(hit => !this.covered(hit, covers)) : [...found];
    // Pages are read from the one in view outwards, but the matches are listed in document order,
    // so Next and Previous walk the document; the first match shown is the nearest one found.
    const publish = (done: number): void => {
      const shownBefore = this.currentHit();
      const ordered = [...hits].sort((a, b) => a.page - b.page);
      this.hits.set(ordered);
      this.fallbackPages.set([...fallback]);
      this.findProgress.set(pageCount ? Math.min(done / pageCount, 0.99) : 0);
      const first = hits.length ? ordered.indexOf(hits[0]) + 1 : 0;
      const kept = shownBefore ? ordered.indexOf(shownBefore) + 1 : 0;
      const current = keepAt ? Math.min(keepAt, ordered.length) || first : kept || first;
      this.find.set({
        query,
        current,
        total: hits.length,
        state: hits.length ? PdfFindState.Found : PdfFindState.Pending,
      });
      if (revealFirst && hits.length) {
        revealFirst = false;
        this.reveal();
      }
    };
    for (const pageIndex of searchOrder) {
      const page = this.pageText(doc, pageIndex);
      const size = this.host.pageSize(pageIndex) ?? FALLBACK_PAGE;
      const onPage: SearchHit[] = [];
      if (page) {
        onPage.push(...shown(searchPage(page, pageIndex, query, options)));
      } else {
        fallback.push(pageIndex);
        const runs = await this.host.fallbackPageText(pageIndex).catch(() => []);
        if (run !== this.runId) return;
        onPage.push(...shown(searchFallbackRuns(runs, size, pageIndex, query, options)));
      }
      const edited = boxRuns.get(pageIndex);
      if (edited) {
        onPage.push(...searchFallbackRuns(edited, size, pageIndex, query, options));
        onPage.sort((a, b) => (a.boxes[0]?.top ?? 0) - (b.boxes[0]?.top ?? 0));
      }
      hits.push(...onPage);
      scanned++;
      if (performance.now() - sliceStart > sliceMs) {
        publish(scanned);
        await yieldToUi();
        if (run !== this.runId) return;
        sliceStart = performance.now();
      }
    }
    publish(pageCount);
    if (!hits.length) this.find.update(status => ({ ...status, state: PdfFindState.NotFound }));
    this.findProgress.set(1);
  }

  /** Where the text editor's boxes hide the page's own text: a match there is no longer shown. */
  private coveredText(): readonly CoveredArea[] {
    return (this.text?.boxes() ?? []).flatMap(box =>
      box.cover ? [{ page: box.page, ...box.cover }] : []
    );
  }

  /** The text typed in the editor's text boxes, page by page, searched like the page's own text. */
  private editedText(): Map<number, FallbackTextRun[]> {
    const runs = new Map<number, FallbackTextRun[]>();
    for (const box of this.text?.boxes() ?? []) {
      if ((box.kind && box.kind !== 'text') || !box.text.trim()) continue;
      const run: FallbackTextRun = { text: box.text, ...box.rect };
      runs.set(box.page, [...(runs.get(box.page) ?? []), run]);
    }
    return runs;
  }

  private covered(hit: SearchHit, covers: readonly CoveredArea[]): boolean {
    const size = this.host.pageSize(hit.page) ?? FALLBACK_PAGE;
    return hit.boxes.some(box => {
      const x = (box.left + box.width / 2) * size.width;
      const y = (box.top + box.height / 2) * size.height;
      return covers.some(
        c => c.page === hit.page && x >= c.x && x <= c.x + c.width && y >= c.y && y <= c.y + c.height
      );
    });
  }

  /** True when the matches can be marked for redaction: the text tools are there and at least one match has a drawn area. */
  readonly canRedact = computed(() => !!this.text && this.hits().some(hit => hit.boxes.length > 0));
  /** How many redaction boxes the last "redact all" added; null before it was used for this search. */
  readonly redacted = signal<number | null>(null);

  /**
   * Puts a redaction box over every match of the search. Nothing is removed yet: the boxes go
   * through the usual redaction review, where each can be dropped before the content is cut out.
   */
  redactMatches(): number {
    const text = this.text;
    if (!text) return 0;
    const areas = hitRedactions(this.hits(), page => this.host.pageSize(page) ?? FALLBACK_PAGE);
    areas.forEach(area => text.addRedactionAt(area.page, area.rect));
    this.redacted.set(areas.length);
    return areas.length;
  }

  /** Copies the line the current match is on. */
  copyMatch(): Promise<boolean> {
    return this.copy(this.currentHit()?.context ?? '');
  }

  /** Copies the text of a page (the one shown by default), in reading order. */
  async copyPage(pageIndex: number = this.host.currentPage()): Promise<boolean> {
    const page = this.pageText(await this.load(), pageIndex);
    const text = page
      ? page.lines.map(line => line.text).join('\n')
      : (await this.host.fallbackPageText(pageIndex).catch(() => []))
          .map(item => item.text)
          .join('\n');
    return this.copy(text);
  }

  private async copy(text: string): Promise<boolean> {
    let done = false;
    if (text) {
      try {
        await navigator.clipboard.writeText(text);
        done = true;
      } catch {
        done = false;
      }
    }
    this.copied.set(done);
    return done;
  }
}
