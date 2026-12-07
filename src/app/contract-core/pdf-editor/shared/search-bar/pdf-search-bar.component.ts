import { PdfPagesPipe } from '../helper/pdf-pages.pipe';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { InlineSvgComponent } from '../../../../shared/components/ui/inline-svg/inline-svg.component';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { rememberSearch } from '../../pdf-find';
import { PdfFindOptions } from '../../models/find-pdf-find-options.model';
import { PdfFindState } from '../../enums/find-pdf-find-state.enum';
import { ReplaceBlock } from '../../enums/find-replace-replace-block.enum';
import { ReplaceOutcome } from '../../enums/find-replace-replace-outcome.enum';
import { FindReplaceService } from '../../features/find-replace/services/find-replace/find-replace.service';
import { PDF_SEARCH_SOURCE } from '../../features/text-search/pdf-search-source.token';
import type {
  PdfSearchSource,
  SearchOptions,
} from '../../types/text-search.types';
import { readRecentSearches, writeRecentSearches } from './recent-searches';
import { SEARCH_DELAY_MS } from '../../constants/search-bar.constants';

export { RECENT_SEARCHES_KEY } from '../../constants/search-bar-2.constants';

/** Pages listed before "+n" shows the rest. */
const SHOWN_PAGES = 24;

/**
 * Searches the shown PDF: hits are counted and highlighted as you type, Enter and Shift+Enter step
 * through them, and the pages with hits are listed to jump to. Recent searches come back on focus.
 */
@Component({
  selector: 'dc-pdf-search-bar',
  imports: [PdfPagesPipe, TranslatePipe, InlineSvgComponent],
  templateUrl: './pdf-search-bar.component.html',
  styleUrl: './pdf-search-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'search', class: 'pdf-search-bar' },
})
export class PdfSearchBarComponent {
  readonly closed = output<void>();
  /** The screen allows find and replace: the bar offers its replace row. */
  readonly replaceOffered = input(false);
  protected readonly engine: PdfSearchSource =
    inject(PDF_SEARCH_SOURCE, { optional: true }) ?? inject(PdfEngine);
  protected readonly State = PdfFindState;
  protected readonly replace = inject(FindReplaceService, { optional: true });
  private readonly injector = inject(Injector);
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('input');
  private readonly replaceInput = viewChild<ElementRef<HTMLInputElement>>('replaceInput');
  private timer: ReturnType<typeof setTimeout> | null = null;

  protected readonly replacement = signal('');
  protected readonly replaceShown = computed(() => this.replaceOffered() && !!this.replace?.open());
  /** What the replace row says, as a translation key with its values; null when there is nothing to say. */
  protected readonly replaceStatus = computed<{ key: string; params?: object } | null>(() => {
    const replace = this.replace;
    if (!replace) return null;
    const blocked = replace.blocked();
    if (blocked === ReplaceBlock.ReadOnly) return { key: 'PDF_EDITOR_REPLACE_READ_ONLY' };
    if (blocked === ReplaceBlock.NotEditing) return { key: 'PDF_EDITOR_REPLACE_NOT_EDITING' };
    if (replace.working()) return { key: 'PDF_EDITOR_REPLACE_WORKING' };
    if (replace.scanning()) return { key: 'PDF_EDITOR_REPLACE_SCANNING' };
    const outcome = replace.outcome();
    if (outcome?.kind === ReplaceOutcome.Declined) return { key: 'PDF_EDITOR_REPLACE_DECLINED' };
    if (outcome?.kind === ReplaceOutcome.Replaced) {
      return { key: 'PDF_EDITOR_REPLACE_DONE', params: { n: outcome.replaced } };
    }
    if (!this.engine.find().query) return null;
    if (replace.noText()) return { key: 'PDF_EDITOR_REPLACE_NO_TEXT' };
    if (!replace.count()) return { key: 'PDF_EDITOR_REPLACE_NONE' };
    return replace.capped()
      ? { key: 'PDF_EDITOR_REPLACE_CAPPED', params: { n: replace.count() } }
      : { key: 'PDF_EDITOR_REPLACE_COUNT', params: { n: replace.count() } };
  });
  protected readonly replaceBusy = computed(
    () => !!this.replace && (this.replace.working() || this.replace.scanning())
  );
  protected readonly showRecent = signal(false);
  protected readonly showAll = signal(false);
  protected readonly recent = signal<string[]>(readRecentSearches());
  protected readonly shownPages = computed(() =>
    this.showAll() ? this.engine.pageMatches() : this.engine.pageMatches().slice(0, SHOWN_PAGES)
  );
  protected readonly hiddenPages = computed(
    () => this.engine.pageMatches().length - this.shownPages().length
  );
  protected readonly searching = computed(() => {
    const progress = this.engine.findProgress();
    return progress > 0 && progress < 1;
  });

  constructor() {
    afterNextRender(() => (this.replaceInput() ?? this.input()).nativeElement.focus());
    effect(() => {
      if (!this.replaceShown()) return;
      untracked(() => {
        this.scanForReplace(this.engine.find().query);
        afterNextRender(() => this.replaceInput()?.nativeElement.focus(), {
          injector: this.injector,
        });
      });
    });
    // Text changed outside the bar (undo, redo) moves the replace count; the hits follow it.
    effect(() => {
      this.replace?.count();
      if (!this.replaceShown() || this.replaceBusy()) return;
      untracked(() => {
        const { query } = this.engine.find();
        if (query && !this.timer) this.engine.search(query, { refresh: true });
      });
    });
    inject(DestroyRef).onDestroy(() => this.cancelTimer());
    // A query is remembered once it finds something.
    effect(() => {
      const { query, total } = this.engine.find();
      if (query && total) untracked(() => this.remember(query));
    });
  }

  protected onInput(event: Event): void {
    const query = (event.target as HTMLInputElement).value;
    this.showAll.set(false);
    this.cancelTimer();
    this.timer = setTimeout(() => this.run(query), SEARCH_DELAY_MS);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (this.openReplaceFromKey(event)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.step(event.shiftKey);
    }
  }

  protected onReplaceKeydown(event: KeyboardEvent): void {
    if (this.openReplaceFromKey(event)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      void this.replaceNext();
    }
  }

  protected toggleReplace(): void {
    const replace = this.replace;
    if (!replace) return;
    if (replace.open()) replace.close();
    else replace.open.set(true);
  }

  protected async replaceNext(): Promise<void> {
    const replace = this.replace;
    if (!replace) return;
    await replace.replaceNext(this.queryText(), this.replaceOptions(), this.replacement());
    this.searchAfterReplace();
  }

  protected async replaceAll(): Promise<void> {
    const replace = this.replace;
    if (!replace) return;
    await replace.replaceEverywhere(this.queryText(), this.replaceOptions(), this.replacement());
    this.searchAfterReplace();
  }

  /** The count and the highlights follow the text as it is after a replacement. */
  private searchAfterReplace(): void {
    if (this.replace?.outcome()?.kind !== ReplaceOutcome.Replaced) return;
    const query = this.queryText();
    if (query) this.engine.search(query, { refresh: true });
  }

  /** Next hit, or the previous one with `previous`; searches first when typing has not settled. */
  protected step(previous: boolean): void {
    const query = this.input().nativeElement.value.trim();
    if (!query) return;
    if (this.timer || query !== this.engine.find().query) {
      this.cancelTimer();
      this.run(query);
      return;
    }
    this.engine.search(query, { again: true, previous });
  }

  protected toggle(option: keyof PdfFindOptions): void {
    this.engine.findOptions.update(o => ({ ...o, [option]: !o[option] }));
    const query = this.input().nativeElement.value.trim();
    if (query) this.engine.search(query);
    this.scanForReplace(query);
  }

  protected useRecent(query: string): void {
    this.input().nativeElement.value = query;
    this.showRecent.set(false);
    this.run(query);
  }

  protected goToPage(page: number): void {
    this.engine.goToPage(page);
  }

  protected close(): void {
    this.cancelTimer();
    this.replace?.close();
    this.engine.clearSearch();
    this.closed.emit();
  }

  private run(query: string): void {
    this.timer = null;
    const q = query.trim();
    if (q) {
      this.engine.search(q);
      this.showRecent.set(false);
    } else {
      this.engine.clearSearch();
    }
    this.scanForReplace(q);
  }

  /** Ctrl+H (Cmd+H) shows the replace row and moves to it. */
  private openReplaceFromKey(event: KeyboardEvent): boolean {
    if (!this.replaceOffered() || !this.replace) return false;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'h') return false;
    event.preventDefault();
    if (this.replace.open()) this.replaceInput()?.nativeElement.focus();
    else this.replace.open.set(true);
    return true;
  }

  private queryText(): string {
    return this.input().nativeElement.value.trim();
  }

  private replaceOptions(): SearchOptions {
    const o = this.engine.findOptions();
    return {
      matchCase: o.caseSensitive,
      wholeWord: o.entireWord,
      matchDiacritics: o.matchDiacritics,
    };
  }

  private scanForReplace(query: string): void {
    if (this.replaceShown()) void this.replace?.search(query.trim(), this.replaceOptions());
  }

  private remember(query: string): void {
    const next = rememberSearch(this.recent(), query);
    if (next.join('\n') === this.recent().join('\n')) return;
    this.recent.set(next);
    writeRecentSearches(next);
  }

  private cancelTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
