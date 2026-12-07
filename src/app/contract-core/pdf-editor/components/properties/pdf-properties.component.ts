import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslateModule } from '@ngx-translate/core';
import type { TextStyle } from '../../types/properties-text-style.types';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import {
  fieldKey,
  PdfFieldStore,
} from '../../services/field-store/pdf-field-store.service';
import { rectOf } from '../../pdf-geometry';
import { PdfRect } from '../../models/geometry-pdf-rect.model';
import { isRotatable, rotationFromInput, rotationOf } from '../../pdf-field-rotation';
import { ROTATION_LIMIT } from '../../constants/field-rotation.constants';
import { PdfFieldAppearanceComponent } from '../field-appearance/pdf-field-appearance.component';
import { formattingChange, geometryChange, isImageLike, sectionsFor } from '../../pdf-properties';
import { DEFAULT_TEXT_STYLE, MAX_FONT_SIZE, MIN_FONT_SIZE } from '../../constants/properties.constants';

/**
 * The properties of the field being edited, right in the editor: required, locked, label, default
 * value, text style, position and size. Every change is one undo step and is saved like a move.
 */
@Component({
  selector: 'dc-pdf-properties',
  imports: [TranslateModule, MatIconModule, PdfFieldAppearanceComponent],
  templateUrl: './pdf-properties.component.html',
  styleUrl: './pdf-properties.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfPropertiesComponent {
  private readonly context = inject(PdfEditorContext);
  private readonly store = inject(PdfFieldStore);
  private readonly engine = inject(PdfEngine);

  protected readonly minFont = MIN_FONT_SIZE;
  protected readonly maxFont = MAX_FONT_SIZE;

  protected readonly field = computed(() => {
    const id = this.context.properties();
    return id === null ? undefined : this.store.byId().get(id);
  });
  protected readonly imageLike = computed(() => {
    const field = this.field();
    return !!field && isImageLike(field.type);
  });
  protected readonly locked = computed(() => !!this.field()?.immutable);
  protected readonly rotatable = computed(() => {
    const field = this.field();
    return !!field && isRotatable(field.type) && this.context.features().fieldRotation;
  });
  protected readonly rotation = computed(() => {
    const field = this.field();
    return field ? rotationOf(field) : 0;
  });
  protected readonly rotationLimit = ROTATION_LIMIT;
  protected readonly appearanceOn = computed(() => this.context.features().fieldAppearance);
  protected readonly lang = this.context.lang;
  protected readonly defaultRadius = computed(() =>
    this.context.features().fieldRadius ? this.context.fieldRadius() : 3
  );
  protected readonly sections = computed(() => {
    const field = this.field();
    return field ? sectionsFor(field.type) : { value: false, format: false };
  });
  protected readonly format = computed<TextStyle>(() => ({
    ...DEFAULT_TEXT_STYLE,
    ...this.field()?.formatting,
  }));
  protected readonly rect = computed<PdfRect>(() => {
    const field = this.field();
    return field ? rectOf(field) : { x: 0, y: 0, width: 0, height: 0 };
  });

  protected round(value: number): number {
    return Math.round(value * 10) / 10;
  }

  protected patch(change: Parameters<PdfFieldStore['patch']>[1]): void {
    const field = this.field();
    if (!field) return;
    this.store.patch(fieldKey(field), change);
    this.context.edited();
  }

  protected style(change: Partial<TextStyle>): void {
    const field = this.field();
    if (field) this.patch(formattingChange(field, change));
  }

  protected move(change: Partial<PdfRect>): void {
    const field = this.field();
    if (!field) return;
    const others = (this.store.byPage().get(field.page) ?? [])
      .filter(other => fieldKey(other) !== fieldKey(field))
      .map(rectOf);
    this.patch({
      ...geometryChange(field, change, this.engine.pageSize(field.page), others),
      sizeUserResized: change.width !== undefined || change.height !== undefined ? true : undefined,
    });
  }

  protected turn(event: Event): void {
    const raw = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(raw)) this.patch({ rotation: rotationFromInput(raw) });
  }

  protected advanced(): void {
    const field = this.field();
    if (field) this.context.requestSettings(field);
  }

  protected close(): void {
    this.context.properties.set(null);
  }
}
