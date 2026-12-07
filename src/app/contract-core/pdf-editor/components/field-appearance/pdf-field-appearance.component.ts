import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { FieldBorderStyle } from '../../enums/field-border-style.enum';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { appearanceChange, appearanceOf, appearanceReset } from '../../shared/dom-field-layer/pdf-field-appearance';
import { APPEARANCE_BORDER_COLORS, APPEARANCE_BORDER_STYLES, APPEARANCE_FILL_OPACITIES, APPEARANCE_OPACITIES, APPEARANCE_RADII } from '../../constants/dom-field-layer.constants';
import { type FieldAppearance } from '../../models/dom-field-layer-field-appearance.model';
import { PdfFieldViewComponent } from '../../shared/dom-field-layer/pdf-field-view.component';

const PREVIEW_WIDTH = 236;
const PREVIEW_HEIGHT = 64;

/**
 * A field's own look: corner roundness, edge style and colour, and opacity, with a live preview
 * drawn by the same renderer as the page. It only reports changes; the host saves them as one
 * undo step each.
 */
@Component({
  selector: 'dc-pdf-field-appearance',
  imports: [TranslateModule, PdfFieldViewComponent],
  templateUrl: './pdf-field-appearance.component.html',
  styleUrl: './pdf-field-appearance.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfFieldAppearanceComponent {
  readonly field = input.required<FieldInterfaceNew>();
  readonly lang = input('en');
  readonly disabled = input(false);
  /** The editor-wide corner roundness, shown on the Default choice. */
  readonly defaultRadius = input(3);
  readonly changed = output<Partial<FieldInterfaceNew>>();

  protected readonly Style = FieldBorderStyle;
  protected readonly radii = APPEARANCE_RADII;
  protected readonly styles = APPEARANCE_BORDER_STYLES;
  protected readonly colors = APPEARANCE_BORDER_COLORS;
  protected readonly fillOpacities = APPEARANCE_FILL_OPACITIES;
  protected readonly opacities = APPEARANCE_OPACITIES;

  protected readonly look = computed(() => appearanceOf(this.field()));
  protected readonly customised = computed(() => Object.keys(this.look()).length > 0);
  protected readonly noEdge = computed(() => this.look().borderStyle === FieldBorderStyle.None);
  /** The field's edge colour when it is not one of the offered swatches, else null. */
  protected readonly customColor = computed(() => {
    const color = this.look().borderColor;
    return color && !this.colors.includes(color) ? color : null;
  });
  protected readonly defaultCustomColor = APPEARANCE_BORDER_COLORS[1];

  /** The field at the preview's origin, so the renderer draws it inside the preview box. */
  protected readonly previewField = computed<FieldInterfaceNew>(() => ({
    ...this.field(),
    position: { x: 0, y: 0 },
  }));
  protected readonly previewZoom = computed(() => {
    const { width, height } = this.field().size;
    return Math.min(
      1,
      PREVIEW_WIDTH / Math.max(1, width + 2),
      PREVIEW_HEIGHT / Math.max(1, height + 2)
    );
  });
  protected readonly previewSize = computed(() => ({
    width: Math.ceil((this.field().size.width + 2) * this.previewZoom()),
    height: Math.ceil((this.field().size.height + 2) * this.previewZoom()),
  }));

  protected set(change: { [K in keyof FieldAppearance]?: FieldAppearance[K] | null }): void {
    if (this.disabled()) return;
    this.changed.emit(appearanceChange(change));
  }

  protected pickColor(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.set({ borderColor: value });
  }

  protected reset(): void {
    if (this.disabled()) return;
    this.changed.emit(appearanceReset());
  }

  protected percent(value: number): string {
    return Math.round(value * 100) + '%';
  }
}
