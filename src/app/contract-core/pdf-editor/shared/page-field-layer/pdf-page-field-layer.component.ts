import { fieldKey } from '../helper/field-key';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { ApprovalInlineTextEntry } from '../../types/approval-inline-text-entry.types';
import { PdfGuideLine } from '../../models/model-pdf-guide-line.model';
import { PdfFieldViewComponent, enlargeLimits } from '../dom-field-layer/pdf-field-view.component';
import { signHereSide, type SignHereSide } from '../dom-field-layer/sign-here-side';
import type { PdfLayerItem, PdfLayerPointer } from '../../types/pdf-page-field-layer.types';
export type { PdfLayerItem, PdfLayerPointer } from '../../types/pdf-page-field-layer.types';

/**
 * The field layer of one page: sits over the pdf.js canvas at the page's zoomed size
 * and draws every field of that page. Fields are in PDF points at scale 1.
 */
@Component({
  selector: 'dc-pdf-page-field-layer',
  imports: [PdfFieldViewComponent],
  templateUrl: './pdf-page-field-layer.component.html',
  styleUrl: './pdf-page-field-layer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-page-index]': 'pageIndex()',
    '(focusin)': 'rememberFocus($event)',
  },
})
export class PdfPageFieldLayerComponent {
  protected readonly key = fieldKey;
  readonly pageIndex = input.required<number>();
  readonly items = input<PdfLayerItem[]>([]);
  readonly zoom = input<number>(1);
  readonly lang = input<string>('en');
  readonly hidden = input<boolean>(false);
  readonly previewId = input<string | null>(null);
  /** Fields moved together with the same preview offset (a group drag). */
  readonly previewGroup = input<ReadonlySet<string> | null>(null);
  readonly preview = input<{
    dx: number;
    dy: number;
    scale: number;
    rotation?: number;
  } | null>(null);
  readonly grid = input<boolean>(false);
  /** Grid spacing in scene units (PDF points at scale 1). */
  readonly gridStep = input<number>(30);
  protected readonly gridPath = computed(() => {
    const step = this.gridStep();
    return `M${step} 0V${step} M0 ${step}H${step}`;
  });
  readonly guides = input<PdfGuideLine[]>([]);
  /** Page size in scene units (PDF points at scale 1). */
  readonly pageWidth = input<number>(0);
  readonly pageHeight = input<number>(0);
  readonly inlineTextEntry = input<ApprovalInlineTextEntry | null>(null);

  /** While signing, how large each field may grow before it reaches the one beside it. */
  protected readonly enlargeLimitOf = computed(() => {
    const items = this.items().filter(item => item.look.mode === 'approval');
    const limits = enlargeLimits(
      items.map(({ field }) => ({
        x: field.position?.x ?? 0,
        y: field.position?.y ?? 0,
        width: field.size?.width ?? 0,
        height: field.size?.height ?? 0,
      })),
      this.pageWidth(),
      this.pageHeight()
    );
    return new Map(items.map((item, index) => [fieldKey(item.field), limits[index]]));
  });

  /** While signing, the side of each field its "Sign here" tag takes: free of the page edge and other fields. */
  protected readonly signHereSideOf = computed(() => {
    const all = this.items();
    const rects = all.map(({ field }) => ({
      x: field.position?.x ?? 0,
      y: field.position?.y ?? 0,
      width: field.size?.width ?? 0,
      height: field.size?.height ?? 0,
    }));
    const page = {
      width: this.pageWidth() || Number.POSITIVE_INFINITY,
      height: this.pageHeight() || Number.POSITIVE_INFINITY,
    };
    const rtl = this.lang() === 'ar';
    const zoom = this.zoom() || 1;
    const scale = Math.min(13, Math.max(10, 10 * zoom)) / 10 / zoom;
    const sides = new Map<string, SignHereSide>();
    all.forEach((item, index) => {
      if (item.look.mode !== 'approval') return;
      // A little room around each other field keeps the tag off its corner badges.
      const others = rects
        .filter((_, other) => other !== index)
        .map(r => ({ x: r.x - 8, y: r.y - 8, width: r.width + 16, height: r.height + 16 }));
      sides.set(fieldKey(item.field), signHereSide(rects[index], others, page, rtl, scale));
    });
    return sides;
  });

  readonly pointer = output<PdfLayerPointer>();
  readonly rotationReset = output<string>();
  /** Editing: Enter or Space on a focused field, and Delete on it. */
  readonly fieldSelect = output<string>();
  readonly fieldRemove = output<string>();
  readonly arrangeKey = output<{ fieldId: string; event: KeyboardEvent }>();
  readonly arrangeAction = output<{ fieldId: string; action: 'edit' | 'reset' }>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly lastFocused = signal<string | null>(null);

  /** The fields in reading order, so the arrows walk the page top to bottom, then along the row. */
  private readonly order = computed(() =>
    this.items()
      .filter(item => item.look.mode === 'edit' && item.look.interactive)
      .map(item => item.field)
      .sort(
        (a, b) =>
          (a.position?.y ?? 0) - (b.position?.y ?? 0) || (a.position?.x ?? 0) - (b.position?.x ?? 0)
      )
      .map(field => fieldKey(field))
  );

  /** The one field of the page Tab lands on: the one last focused, else the selected one, else the first. */
  protected readonly tabStopKey = computed(() => {
    const keys = this.order();
    const last = this.lastFocused();
    if (last && keys.includes(last)) return last;
    const selected = this.items().find(
      item => item.look.selected && keys.includes(fieldKey(item.field))
    );
    return selected ? fieldKey(selected.field) : (keys[0] ?? null);
  });

  protected rememberFocus(event: FocusEvent): void {
    const id = (event.target as HTMLElement | null)?.getAttribute?.('data-field-id');
    if (id && this.order().includes(id)) this.lastFocused.set(id);
  }

  protected onEditKey(id: string, event: KeyboardEvent): void {
    const keys = this.order();
    const at = keys.indexOf(id);
    const step = (to: number): void => this.focusField(keys[(to + keys.length) % keys.length]);
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        step(at + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        step(at - 1);
        break;
      case 'Home':
        step(0);
        break;
      case 'End':
        step(keys.length - 1);
        break;
      case 'Enter':
      case ' ':
        this.fieldSelect.emit(id);
        break;
      case 'Delete':
      case 'Backspace':
        this.fieldRemove.emit(id);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private focusField(id: string | undefined): void {
    if (!id) return;
    this.lastFocused.set(id);
    Array.from(this.host.querySelectorAll<HTMLElement>('dc-pdf-field-view'))
      .find(view => view.getAttribute('data-field-id') === id)
      ?.focus();
  }
}
