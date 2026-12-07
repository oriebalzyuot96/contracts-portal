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
  signal,
  untracked,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { DialogFocus } from '../../../editor-port/dialog-focus';
import { injectIsRtl } from '../../../safety-shared/feature-direction';
import { PDF_COMPARE_PAGE_RENDERER } from '../../compare-page-renderer';
import { pageOfChange, placedBoxes } from '../../compare-placement';
import { CHANGE_KIND_KEYS } from '../../../../constants/compare-versions.constants';
import { VersionSide } from '../../../../enums/compare-versions-version-side.enum';
import { CompareVersionsService } from '../../services/compare-versions/compare-versions.service';
import type { ComparePane } from '../../../../types/compare-versions-compare-side-by-side.types';

const RENDER_WIDTH = 560;
const SIDES: readonly VersionSide[] = [VersionSide.Earlier, VersionSide.Later];
const TITLE_KEYS: Readonly<Record<VersionSide, string>> = {
  [VersionSide.Earlier]: 'PDF_EDITOR_CMP_EARLIER',
  [VersionSide.Later]: 'PDF_EDITOR_CMP_LATER',
};

/**
 * Both versions next to each other on the page of the change being read, with the changed words
 * highlighted in each and the current change emphasised.
 */
@Component({
  selector: 'dc-pdf-compare-side-by-side',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './compare-side-by-side.component.html',
  styleUrl: './compare-side-by-side.component.scss',
})
export class CompareSideBySideComponent {
  protected readonly compare = inject(CompareVersionsService);
  private readonly renderer = inject(PDF_COMPARE_PAGE_RENDERER);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly focus = new DialogFocus();
  private readonly held = new Set<Uint8Array>();

  protected readonly rtl = injectIsRtl();
  protected readonly kindKeys = CHANGE_KIND_KEYS;
  protected readonly undrawn = signal<ReadonlySet<VersionSide>>(new Set());

  protected readonly panes = computed<ComparePane[]>(() => {
    const comparison = this.compare.comparison();
    const change = this.compare.activeChange() ?? this.compare.changes()[0];
    if (!comparison || !change) return [];
    return SIDES.map(side => {
      const pageIndex = pageOfChange(change, side);
      const sizes = side === VersionSide.Earlier ? comparison.earlierPages : comparison.laterPages;
      const size = pageIndex === null ? undefined : sizes[pageIndex];
      return {
        side,
        titleKey: TITLE_KEYS[side],
        isOpenDocument: side === this.compare.openSide(),
        pageIndex: size ? pageIndex : null,
        aspectRatio: size ? `${size.width} / ${size.height}` : '1 / 1.414',
        boxes:
          size && pageIndex !== null
            ? placedBoxes(comparison.changes, side, pageIndex, size, change.index)
            : [],
      };
    });
  });

  constructor() {
    effect(() => {
      if (this.compare.sideBySideOpen()) {
        afterNextRender(() => this.focus.enter(this.element.querySelector<HTMLElement>('h2')), {
          injector: this.injector,
        });
      } else {
        untracked(() => this.leave());
      }
    });
    effect(() => {
      if (!this.compare.sideBySideOpen()) return;
      const pages = this.panes().map(pane => pane.pageIndex);
      untracked(() => afterNextRender(() => void this.draw(pages), { injector: this.injector }));
    });
    inject(DestroyRef).onDestroy(() => this.leave());
  }

  protected close(): void {
    this.compare.closeSideBySide();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    this.focus.trap(event, event.currentTarget as HTMLElement);
  }

  private async draw(pages: readonly (number | null)[]): Promise<void> {
    const failed = new Set<VersionSide>();
    await Promise.all(
      SIDES.map(async (side, index) => {
        const pageIndex = pages[index];
        const bytes = this.compare.bytesOf(side);
        const canvas = this.element.querySelector<HTMLCanvasElement>(`canvas[data-side="${side}"]`);
        if (pageIndex === null || pageIndex === undefined || !bytes || !canvas) return;
        this.held.add(bytes);
        try {
          await this.renderer.render(bytes, pageIndex, canvas, RENDER_WIDTH);
        } catch {
          if (this.panes()[index]?.pageIndex === pageIndex) failed.add(side);
        }
      })
    );
    this.undrawn.set(failed);
  }

  private leave(): void {
    for (const bytes of this.held) this.renderer.release(bytes);
    this.held.clear();
    this.focus.leave();
  }
}
