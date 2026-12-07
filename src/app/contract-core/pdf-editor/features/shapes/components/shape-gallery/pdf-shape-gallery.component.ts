import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { startWith } from 'rxjs';
import { matchesShape, presetOutline, SHAPE_CATALOGUE, shapeNameKey } from '../../shape-catalogue';
import { SHAPE_GROUPS } from '../../../../constants/shapes.constants';
import type { GalleryGroup } from '../../../../models/shapes-gallery-group.model';

/** The outline as a small picture, drawn in the text colour through a mask. */
function thumbnail(prst: string): string {
  const d = presetOutline(prst, 40, 28, undefined);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 44 32" fill="none" stroke="black" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"><path d="${d}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** The shapes of Insert > Shapes, grouped, with a search box. */
@Component({
  selector: 'dc-pdf-shape-gallery',
  imports: [TranslateModule],
  templateUrl: './pdf-shape-gallery.component.html',
  styleUrl: './pdf-shape-gallery.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfShapeGallery {
  private readonly translate = inject(TranslateService);
  private readonly lang = toSignal(this.translate.onLangChange.pipe(startWith(null)));

  readonly picked = output<string>();
  private readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('searchBox');

  constructor() {
    afterNextRender(() => this.searchBox()?.nativeElement.focus({ preventScroll: true }));
  }
  protected readonly query = signal('');

  protected readonly groups = computed<GalleryGroup[]>(() => {
    this.lang();
    const query = this.query();
    return SHAPE_GROUPS.map(group => ({
      group,
      items: SHAPE_CATALOGUE.filter(entry => entry.group === group)
        .map(entry => ({
          entry,
          name: this.translate.instant(shapeNameKey(entry.id)),
          thumb: thumbnail(entry.thumb),
        }))
        .filter(item => matchesShape(item.entry, item.name, query)),
    })).filter(g => g.items.length);
  });

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }
}
