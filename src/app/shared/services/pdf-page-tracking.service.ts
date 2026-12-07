import { computed, Injectable, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';

/**
 * Pages the reader has seen in the open document. The portal keeps this in memory only:
 * there is no approval session to save it against.
 */
@Injectable({ providedIn: 'root' })
export class PdfPageTrackingService {
  private readonly viewed = signal<Set<number>>(new Set());
  private readonly total = signal(0);
  private readonly current = signal(0);

  readonly viewedPagesSig = this.viewed.asReadonly();
  readonly totalPagesSig = this.total.asReadonly();
  readonly currentPageSig = this.current.asReadonly();
  readonly allPagesViewedSig = computed(() => this.total() > 0 && this.viewed().size >= this.total());
  readonly viewedPages$ = toObservable(this.viewed);
  readonly totalPages$ = toObservable(this.total);

  initializeTracking(totalPages: number, initialPage = 0, _documentId?: string | number | null, _documentStep?: number | null): number {
    this.total.set(totalPages);
    this.viewed.set(new Set([initialPage]));
    this.current.set(initialPage);
    return initialPage;
  }

  markPageAsViewed(pageIndex: number): void {
    this.markPagesAsViewed([pageIndex]);
  }

  markPagesAsViewed(pageIndexes: Iterable<number>): void {
    const next = new Set(this.viewed());
    for (const i of pageIndexes) next.add(i);
    if (next.size !== this.viewed().size) this.viewed.set(next);
  }

  setCurrentPage(pageIndex: number): void {
    this.current.set(pageIndex);
    this.markPageAsViewed(pageIndex);
  }

  getCurrentPage(): number {
    return this.current();
  }

  setTotalPages(total: number): void {
    this.total.set(total);
  }

  forceSave(): void {}

  prepareForStepSwitch(_newDocumentId: string | number, _newDocumentStep: number): void {
    this.reset();
  }

  getViewedPages(): Set<number> {
    return this.viewed();
  }

  getTotalPages(): number {
    return this.total();
  }

  allPagesViewed(): boolean {
    return this.allPagesViewedSig();
  }

  getUnviewedPages(): number[] {
    const seen = this.viewed();
    return Array.from({ length: this.total() }, (_, i) => i).filter(i => !seen.has(i));
  }

  getViewedPercentage(): number {
    return this.total() ? Math.round((this.viewed().size / this.total()) * 100) : 0;
  }

  reset(): void {
    this.viewed.set(new Set());
    this.total.set(0);
    this.current.set(0);
  }
}
