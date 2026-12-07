import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { PdfEditorContext } from '../../../../services/context/pdf-context.service';
import { PdfTextService } from '../../../../services/text/pdf-text.service';
import type { ReplaceEdit } from '../../../../types/pdf-text.types';
import type { TextBox } from '../../../../models/text-edit-text-box.model';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { SignatureBreakAnswer } from '../../../../enums/editor-port-signature-break-answer.enum';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import type { SearchOptions } from '../../../../types/text-search.types';
import { ReplaceBlock } from '../../../../enums/find-replace-replace-block.enum';
import { ReplaceOutcome } from '../../../../enums/find-replace-replace-outcome.enum';
import { findRanges, replaceRanges } from '../../find-replace.logic';
import { MAX_REPLACE_MATCHES } from '../../../../constants/find-replace.constants';
import { type TextRange } from '../../../../models/find-replace-text-range.model';
import type { Place } from '../../../../models/find-replace-place.model';
import type { ReplaceMatch } from '../../../../models/find-replace-replace-match.model';

/** Longest stretch of work before input and painting get a turn, in milliseconds. */
const SLICE_MS = 12;
/** Lines opened as boxes per turn while replacing everywhere. */
const APPLY_CHUNK = 25;

function inReadingOrder(a: ReplaceMatch, b: ReplaceMatch): number {
  return (
    a.place.page - b.place.page ||
    a.place.y - b.place.y ||
    a.place.x - b.place.x ||
    a.start - b.start
  );
}

function overlapping(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** One edit per place: every match in a line or box replaced together. */
function editsOf(matches: readonly ReplaceMatch[], replacement: string): ReplaceEdit[] {
  const byPlace = new Map<Place, TextRange[]>();
  for (const match of matches) {
    byPlace.set(match.place, [...(byPlace.get(match.place) ?? []), match]);
  }
  return [...byPlace].map(([place, ranges]): ReplaceEdit => {
    if (place.boxId) return { kind: 'box', id: place.boxId, ranges, replacement };
    return {
      kind: 'line',
      page: place.page,
      line: place.line!,
      text: replaceRanges(place.text, ranges, replacement),
    };
  });
}

/**
 * Find and replace over the PDF's text, for the search bar. A match is found the way the search
 * finds it (Arabic letter forms, harakat, case, whole words) in the page's lines and in the boxes
 * already being edited, and replaced through the text editor: the line opens as a box in its own
 * font, size, colour and direction with the new words, so the change is applied with the rest and
 * taken back with undo. Replacing everywhere is one step back.
 */
@Injectable()
export class FindReplaceService {
  private readonly text = inject(PdfTextService);
  private readonly context = inject(PdfEditorContext);
  private readonly host = inject(PDF_FEATURE_HOST);
  private runId = 0;
  private scanned: {
    query: string;
    options: SearchOptions;
    boxes: readonly TextBox[];
    revision: number;
  } | null = null;
  private signaturesAgreed = false;
  private after: { page: number; y: number; start: number } | null = null;

  constructor() {
    effect(() => {
      const boxes = this.text.boxes();
      const revision = this.host.documentRevision();
      untracked(() => {
        const last = this.scanned;
        if (!last || this.working() || this.scanning()) return;
        const documentChanged = last.revision !== revision;
        if (last.boxes === boxes && !documentChanged) return;
        if (documentChanged) this.outcome.set(null);
        void this.scan(last.query, last.options);
      });
    });
  }

  /** The search bar shows its replace row. */
  readonly open = signal(false);
  readonly matches = signal<readonly ReplaceMatch[]>([]);
  readonly count = computed(() => this.matches().length);
  readonly scanning = signal(false);
  readonly progress = signal(0);
  /** More matches than `MAX_REPLACE_MATCHES`: only the first ones are listed and replaced. */
  readonly capped = signal(false);
  /** The open file has no text to find (a scan, or only pictures). */
  readonly noText = signal(false);
  readonly working = signal(false);
  readonly outcome = signal<{ kind: ReplaceOutcome; replaced: number } | null>(null);

  readonly blocked = computed<ReplaceBlock | null>(() => {
    if (!this.host.canEdit()) return ReplaceBlock.ReadOnly;
    if (!this.text.active() || !this.context.editing()) return ReplaceBlock.NotEditing;
    return null;
  });
  readonly canReplace = computed(
    () => !this.blocked() && !this.working() && !this.scanning() && this.count() > 0
  );

  close(): void {
    this.open.set(false);
    this.reset();
  }

  reset(): void {
    this.runId++;
    this.matches.set([]);
    this.scanning.set(false);
    this.progress.set(0);
    this.capped.set(false);
    this.noText.set(false);
    this.outcome.set(null);
    this.scanned = null;
    this.after = null;
    this.signaturesAgreed = false;
  }

  /** A new search: counts the places to replace from the start of the file. */
  async search(query: string, options: SearchOptions): Promise<void> {
    this.after = null;
    this.outcome.set(null);
    await this.scan(query, options);
  }

  /** Replaces the next match after the last one replaced (the first, at the start); then shows the one after it. */
  async replaceNext(query: string, options: SearchOptions, replacement: string): Promise<void> {
    if (this.blocked() || this.working()) return;
    await this.refresh(query, options);
    const match = this.nextMatch();
    if (!match) return this.finish(ReplaceOutcome.NothingFound, 0);
    if (!(await this.allowed())) return;
    this.working.set(true);
    try {
      this.text.replaceMatches(await this.text.withBoldLines(editsOf([match], replacement)));
      this.after = {
        page: match.place.page,
        y: match.place.y,
        start: match.start + replacement.length,
      };
      await this.scan(query, options);
      this.finish(ReplaceOutcome.Replaced, 1);
      this.showNext();
    } finally {
      this.working.set(false);
    }
  }

  /** Replaces every match in the file as one step back, a few lines at a time. */
  async replaceEverywhere(
    query: string,
    options: SearchOptions,
    replacement: string
  ): Promise<void> {
    if (this.blocked() || this.working()) return;
    this.after = null;
    await this.scan(query, options);
    const matches = this.matches();
    if (!matches.length) return this.finish(ReplaceOutcome.NothingFound, 0);
    if (!(await this.allowed())) return;
    this.working.set(true);
    try {
      const edits = await this.text.withBoldLines(editsOf(matches, replacement));
      for (let at = 0; at < edits.length; at += APPLY_CHUNK) {
        this.text.replaceMatches(edits.slice(at, at + APPLY_CHUNK), at === 0);
        this.progress.set(Math.min(1, (at + APPLY_CHUNK) / edits.length));
        await yieldToUi();
      }
      await this.scan(query, options);
      this.finish(ReplaceOutcome.Replaced, matches.length);
    } finally {
      this.working.set(false);
    }
  }

  /** Lists where `query` can be replaced, page by page, giving input a turn between slices. */
  private async scan(query: string, options: SearchOptions): Promise<void> {
    const run = ++this.runId;
    const needle = query.trim();
    this.capped.set(false);
    this.noText.set(false);
    if (!needle) {
      this.matches.set([]);
      this.scanning.set(false);
      this.progress.set(0);
      this.scanned = null;
      return;
    }
    this.scanning.set(true);
    this.progress.set(0);
    const revision = this.host.documentRevision();
    const boxes = this.text.boxes();
    const found: ReplaceMatch[] = [];
    let sawText = false;
    let capped = false;
    const add = (place: Place): void => {
      for (const range of findRanges(place.text, needle, options)) {
        if (found.length >= MAX_REPLACE_MATCHES) {
          capped = true;
          return;
        }
        found.push({ ...range, place });
      }
    };
    for (const box of boxes) {
      if (box.kind && box.kind !== 'text') continue;
      sawText ||= !!box.text.trim();
      add({ page: box.page, ...box.rect, text: box.text, boxId: box.id, line: null });
    }
    const pages = this.host.pagesCount();
    let sliceStart = performance.now();
    for (let page = 0; page < pages && !capped; page++) {
      const lines = await this.text.pageLines(page);
      if (run !== this.runId) return;
      for (const line of lines) {
        sawText ||= !!line.text.trim();
        if (boxes.some(box => box.page === page && box.cover && overlapping(box.cover, line))) {
          continue;
        }
        add({
          page,
          x: line.x,
          y: line.y,
          width: line.width,
          height: line.height,
          text: line.text,
          boxId: null,
          line,
        });
      }
      this.progress.set((page + 1) / pages);
      if (performance.now() - sliceStart > SLICE_MS) {
        await yieldToUi();
        if (run !== this.runId) return;
        sliceStart = performance.now();
      }
    }
    found.sort(inReadingOrder);
    this.matches.set(found);
    this.capped.set(capped);
    this.noText.set(!sawText);
    this.scanning.set(false);
    this.progress.set(1);
    this.scanned = { query, options, boxes: this.text.boxes(), revision };
    if (this.host.documentRevision() !== revision) void this.scan(query, options);
  }

  private finish(kind: ReplaceOutcome, replaced: number): void {
    this.outcome.set({ kind, replaced });
  }

  /** Scans again when the search changed or boxes were edited since the last scan. */
  private async refresh(query: string, options: SearchOptions): Promise<void> {
    const last = this.scanned;
    const same =
      !!last &&
      last.query === query &&
      last.boxes === this.text.boxes() &&
      last.revision === this.host.documentRevision() &&
      JSON.stringify(last.options) === JSON.stringify(options);
    if (!same) await this.scan(query, options);
  }

  private nextMatch(): ReplaceMatch | null {
    const list = this.matches();
    const after = this.after;
    if (!after) return list[0] ?? null;
    return (
      list.find(
        m =>
          m.place.page > after.page ||
          (m.place.page === after.page &&
            (m.place.y > after.y || (m.place.y === after.y && m.start >= after.start)))
      ) ??
      list[0] ??
      null
    );
  }

  private showNext(): void {
    const next = this.nextMatch();
    if (next) this.host.revealArea(next.place.page, next.place);
  }

  /** Asks once before changing a signed file; false when the person says no. */
  private async allowed(): Promise<boolean> {
    if (this.signaturesAgreed) return true;
    const answer = await this.host.confirmSignatureBreak();
    if (answer === SignatureBreakAnswer.Cancelled) {
      this.finish(ReplaceOutcome.Declined, 0);
      return false;
    }
    this.signaturesAgreed = true;
    return true;
  }
}
