import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { PdfFindState } from '../../../../enums/find-pdf-find-state.enum';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { TextSearchService } from '../../services/text-search/text-search.service';
import type { SearchHit } from '../../../../types/text-search.types';

const LAYER_CLASS = 'pdf-search-hl-layer';
const BOX_CLASS = 'pdf-search-hl';
const CURRENT_CLASS = 'pdf-search-hl-current';
/** Pages either side of the shown one that get their matches drawn. */
const PAGES_AROUND = 2;

/**
 * Draws the search matches over the pages (the one in focus stronger than the rest), tells screen
 * readers which match is shown, and offers copying the matched line or the page's text. The
 * highlights are drawn inside the viewer's page elements, so the styles are not encapsulated.
 */
@Component({
  selector: 'dc-pdf-search-highlights',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './search-highlights.component.html',
  styleUrl: './search-highlights.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class SearchHighlightsComponent {
  protected readonly search = inject(TextSearchService);
  protected readonly host = inject(PDF_FEATURE_HOST);
  private readonly layers = new Map<number, HTMLElement>();

  protected readonly State = PdfFindState;
  protected readonly active = computed(() => !!this.search.find().query);
  protected readonly currentPage = computed(() => (this.search.currentHit()?.page ?? 0) + 1);

  constructor() {
    effect(() => {
      this.host.viewRevision();
      this.draw(this.search.hits(), this.search.currentHit(), this.host.currentPage());
    });
    inject(DestroyRef).onDestroy(() => {
      this.clear();
      this.search.clearSearch();
    });
  }

  protected copyMatch(): void {
    void this.search.copyMatch();
  }

  protected copyPage(): void {
    void this.search.copyPage();
  }

  private clear(): void {
    for (const layer of this.layers.values()) layer.remove();
    this.layers.clear();
  }

  private draw(hits: readonly SearchHit[], current: SearchHit | null, shown: number): void {
    this.clear();
    if (!hits.length) return;
    const near = (page: number): boolean =>
      Math.abs(page - shown) <= PAGES_AROUND || page === current?.page;
    for (const hit of hits) {
      if (!near(hit.page)) continue;
      const layer = this.layerOf(hit.page);
      if (!layer) continue;
      for (const box of hit.boxes) {
        const mark = layer.ownerDocument.createElement('div');
        mark.className = hit === current ? `${BOX_CLASS} ${CURRENT_CLASS}` : BOX_CLASS;
        mark.style.left = `${box.left * 100}%`;
        mark.style.top = `${box.top * 100}%`;
        mark.style.width = `${box.width * 100}%`;
        mark.style.height = `${box.height * 100}%`;
        layer.appendChild(mark);
      }
    }
  }

  private layerOf(page: number): HTMLElement | null {
    const existing = this.layers.get(page);
    if (existing) return existing;
    const element = this.host.pageElement(page);
    if (!element) return null;
    const layer = element.ownerDocument.createElement('div');
    layer.className = LAYER_CLASS;
    layer.setAttribute('aria-hidden', 'true');
    layer.dir = 'ltr';
    element.appendChild(layer);
    this.layers.set(page, layer);
    return layer;
  }
}
