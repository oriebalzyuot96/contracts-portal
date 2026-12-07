import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { NgbTooltip } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import { InlineSvgComponent } from '../../../../shared/components/ui/inline-svg/inline-svg.component';
import { AlignMode, DistributeAxis } from '../../pdf-arrange';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import type { PdfEditorFeatures } from '../../models/features-pdf-editor-features.model';
import { PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { sectionsFor } from '../../pdf-properties';
import type { AlignButton } from '../../types/pdf-selection-bar.types';

/**
 * The bar over the document while fields are selected: line them up, lock them and copy one
 * field's text style to others. Every button explains itself in a tooltip, since these actions
 * are new to most people placing fields.
 */
@Component({
  selector: 'dc-pdf-selection-bar',
  imports: [TranslateModule, NgbTooltip, InlineSvgComponent],
  templateUrl: './pdf-selection-bar.component.html',
  styleUrl: './pdf-selection-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfSelectionBarComponent {
  readonly align = output<AlignMode>();
  readonly distribute = output<DistributeAxis>();
  readonly detectedCount = input<number | null>(null);
  readonly acceptSuggestions = output<void>();
  readonly dismissSuggestions = output<void>();
  readonly lock = output<void>();
  readonly painter = output<void>();

  private readonly store = inject(PdfFieldStore);
  private readonly context = inject(PdfEditorContext);
  protected get features(): PdfEditorFeatures {
    return this.context.features();
  }
  private get anyTool(): boolean {
    const f = this.features;
    return f.align || f.distribute || f.lock || f.formatPainter;
  }

  protected readonly aligns: AlignButton[] = [
    {
      mode: AlignMode.Left,
      icon: '/assets/images/icons/field-align-left.svg',
      label: 'PDF_EDITOR_ALIGN_LEFT',
    },
    {
      mode: AlignMode.Center,
      icon: '/assets/images/icons/field-align-center.svg',
      label: 'PDF_EDITOR_ALIGN_CENTER',
    },
    {
      mode: AlignMode.Right,
      icon: '/assets/images/icons/field-align-right.svg',
      label: 'PDF_EDITOR_ALIGN_RIGHT',
    },
    {
      mode: AlignMode.Top,
      icon: '/assets/images/icons/field-align-top.svg',
      label: 'PDF_EDITOR_ALIGN_TOP',
    },
    {
      mode: AlignMode.Middle,
      icon: '/assets/images/icons/field-align-middle.svg',
      label: 'PDF_EDITOR_ALIGN_MIDDLE',
    },
    {
      mode: AlignMode.Bottom,
      icon: '/assets/images/icons/field-align-bottom.svg',
      label: 'PDF_EDITOR_ALIGN_BOTTOM',
    },
  ];

  protected readonly count = computed(() => this.store.selectedIds().size);
  protected readonly painting = computed(() => this.context.painter() !== null);
  protected readonly suggested = computed(() => this.context.suggestions().length);
  protected readonly uncertain = computed(
    () => this.context.suggestions().filter(found => found.uncertain).length
  );
  protected readonly progress = this.context.suggestionProgress;
  protected readonly hidden = this.context.suggestionsHidden;
  protected readonly result = this.context.suggestionResult;
  protected resultKey(result: { removed: number }): string {
    return result.removed > 0 ? 'PDF_EDITOR_DETECT_RESULT_REMOVED' : 'PDF_EDITOR_DETECT_RESULT';
  }
  /** Matches the editor's batch for "Add all". */
  protected readonly batch = 25;
  protected readonly detectColor = computed(() => this.context.detectColor());
  private readonly engine = inject(PdfEngine);
  protected readonly position = computed(() => {
    const total = this.suggested();
    const at = this.context.suggestionCursor();
    return total ? `${at >= 0 && at < total ? at + 1 : '–'} / ${total}` : '';
  });

  /** A suggestion is highlighted: the bar offers to add or skip it. */
  protected readonly reviewing = computed(() => {
    const at = this.context.suggestionCursor();
    return at >= 0 && at < this.suggested();
  });

  protected addCurrent(): void {
    const found = this.context.suggestions()[this.context.suggestionCursor()];
    if (found) this.context.acceptSuggestions([found]);
  }

  /** Drops the highlighted suggestion and moves to the next one. */
  protected skipCurrent(): void {
    const list = this.context.suggestions();
    const at = this.context.suggestionCursor();
    if (at < 0 || at >= list.length) return;
    const rest = list.filter((_, i) => i !== at);
    this.context.suggestions.set(rest);
    if (!rest.length) return this.context.suggestionCursor.set(-1);
    const next = Math.min(at, rest.length - 1);
    this.context.suggestionCursor.set(next);
    this.engine.goToPage(rest[next].page);
    requestAnimationFrame(() => this.engine.revealRect(rest[next].page, rest[next]));
  }

  /** Hides the suggestions without losing them; Detect fields brings them back. */
  protected later(): void {
    this.context.suggestionResult.set(null);
    this.context.suggestionsHidden.set(true);
  }

  /** Scrolls to the previous or next suggestion and highlights it. */
  protected step(direction: 1 | -1): void {
    const list = this.context.suggestions();
    if (!list.length) return;
    const current = this.context.suggestionCursor();
    const next =
      current < 0
        ? direction > 0
          ? 0
          : list.length - 1
        : (current + direction + list.length) % list.length;
    this.context.suggestionCursor.set(next);
    const found = list[next];
    this.engine.goToPage(found.page);
    requestAnimationFrame(() => this.engine.revealRect(found.page, found));
  }
  /**
   * The selection tools show from two selected fields up. One field keeps its own controls: lock in
   * its properties, copy format in its menu.
   */
  protected readonly visible = computed(
    () =>
      (this.count() > 1 && this.anyTool) ||
      this.painting() ||
      this.progress() !== null ||
      this.result() !== null ||
      (this.suggested() > 0 && !this.context.suggestionsHidden()) ||
      this.detectedCount() === 0
  );
  protected readonly canAlign = computed(() => this.count() > 1);
  protected readonly canDistribute = computed(() => this.count() > 2);
  protected readonly distributes: { axis: DistributeAxis; icon: string; label: string }[] = [
    {
      axis: DistributeAxis.Horizontal,
      icon: '/assets/images/icons/field-distribute-horizontal.svg',
      label: 'PDF_EDITOR_DISTRIBUTE_H',
    },
    {
      axis: DistributeAxis.Vertical,
      icon: '/assets/images/icons/field-distribute-vertical.svg',
      label: 'PDF_EDITOR_DISTRIBUTE_V',
    },
  ];
  protected readonly allLocked = computed(() => {
    const fields = this.store.selectedFields();
    return fields.length > 0 && fields.every(field => !!field.immutable);
  });
  protected readonly canPaint = computed(() => {
    const field = this.store.selected();
    return !!field && sectionsFor(field.type).format;
  });
}
