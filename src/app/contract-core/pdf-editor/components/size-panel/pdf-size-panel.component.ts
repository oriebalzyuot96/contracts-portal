import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import { placeMenu } from '../../pdf-menu';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import type { Box } from '../../types/pdf-size-panel.types';
const round = (value: number): number => Math.round(value * 10) / 10;

/**
 * Exact size and position of one field, in PDF points: what the corner handle and dragging do,
 * typed in. A value that would leave the page, go below the field's minimum or cover another
 * field is not applied, and the panel says why.
 */
@Component({
  selector: 'dc-pdf-size-panel',
  imports: [TranslateModule],
  templateUrl: './pdf-size-panel.component.html',
  styleUrl: './pdf-size-panel.component.scss',
  host: { '(document:pointerdown)': 'onOutside($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfSizePanelComponent {
  private readonly context = inject(PdfEditorContext);
  private readonly store = inject(PdfFieldStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly keys = ['width', 'height', 'x', 'y'] as const;
  protected readonly labels: Record<keyof Box, string> = {
    width: 'PDF_EDITOR_SIZE_WIDTH',
    height: 'PDF_EDITOR_SIZE_HEIGHT',
    x: 'PDF_EDITOR_SIZE_X',
    y: 'PDF_EDITOR_SIZE_Y',
  };
  protected readonly state = this.context.sizePanel;
  private readonly field = computed(() => {
    const s = this.state();
    return s ? (this.store.byId().get(s.id) ?? null) : null;
  });
  /** The values being edited, reset each time the panel opens, even on the same field. */
  protected readonly box = linkedSignal<Box>(() => {
    this.state();
    const f = this.field();
    return {
      x: round(f?.position?.x ?? 0),
      y: round(f?.position?.y ?? 0),
      width: round(f?.size?.width ?? 0),
      height: round(f?.size?.height ?? 0),
    };
  });
  protected readonly error = computed(() => {
    const s = this.state();
    const b = this.box();
    if (!s) return null;
    if (Object.values(b).some(v => !Number.isFinite(v))) return 'PDF_EDITOR_SIZE_ERR_NUMBER';
    return this.context.checkGeometry(s.id, b as PdfRect);
  });
  protected readonly position = signal({ left: 0, top: 0 });

  constructor() {
    afterRenderEffect(() => {
      const s = this.state();
      const panel = this.panel()?.nativeElement;
      if (!s || !panel) return;
      this.position.set(
        placeMenu(s.x, s.y, panel.offsetWidth, panel.offsetHeight, innerWidth, innerHeight)
      );
      panel.querySelector<HTMLInputElement>('input')?.focus();
    });
  }

  protected set(key: keyof Box, raw: string): void {
    this.box.update(b => ({ ...b, [key]: raw === '' ? NaN : Number(raw) }));
  }

  protected apply(): void {
    const s = this.state();
    if (!s || this.error()) return;
    this.context.applyGeometry(s.id, this.box() as PdfRect);
    this.close();
  }

  protected close(): void {
    this.context.sizePanel.set(null);
  }

  protected onOutside(event: Event): void {
    if (this.state() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }
}
