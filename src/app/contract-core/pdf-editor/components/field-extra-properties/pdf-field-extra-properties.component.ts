import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import {
  readRowTextStyle,
  writeTextStyleToRow,
  type RowTextStyle,
} from '../../../../shared/utils/editor-field-form-sync.util';
import { fieldTypeToEditorAction } from '../../../../shared/types/enums/company/editor-document-action.enum';
import { PropsSectionComponent } from '../../../../shared/modern-editor/props-section/props-section.component';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { PdfFieldPanelBridge } from '../../services/field-panel-bridge/pdf-field-panel-bridge.service';
import type { Axis } from '../../types/field-extra-properties-axis.types';
import { RESIZABLE_TYPES, SQUARE_TYPES } from '../page-layer/pdf-page-layer.component';
import { PDF_EDITOR_FEATURES } from '../../constants/features.constants';

export function boxWith(current: PdfRect, axis: Axis, raw: string, square = false): PdfRect | null {
  const value = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(value)) return null;
  if (square && (axis === 'width' || axis === 'height')) {
    return { ...current, width: value, height: value };
  }
  return { ...current, [axis]: value };
}

/** One piece of the extra properties, so a host can place each in its own section. */
export type ExtraPropertiesPart = 'label' | 'style' | 'lock' | 'signer' | 'geometry';

const ALL_PARTS: readonly ExtraPropertiesPart[] = ['label', 'style', 'lock', 'geometry'];

const TYPE_OF_ACTION = new Map<number, FieldType>(
  Object.entries(fieldTypeToEditorAction).map(([type, action]) => [action, type as FieldType])
);

@Component({
  selector: 'dc-pdf-field-extra-properties',
  imports: [ReactiveFormsModule, TranslateModule, PropsSectionComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './pdf-field-extra-properties.component.html',
  styleUrl: './pdf-field-extra-properties.component.scss',
})
export class PdfFieldExtraPropertiesComponent {
  readonly row = input.required<FormGroup>();
  readonly showStyle = input(true);
  readonly parts = input<readonly ExtraPropertiesPart[]>(ALL_PARTS);

  private readonly bridge = inject(PdfFieldPanelBridge);
  /** The environment lets the sender allow signers to move or resize a field. */
  protected readonly uploadMoveResize = inject(PDF_EDITOR_FEATURES).uploadMoveResize === true;

  protected readonly error = signal<string | null>(null);
  protected readonly styleKeys = ['bold', 'italic', 'underline'] as const;
  protected readonly styleLabels = { bold: 'BOLD', italic: 'ITALIC', underline: 'UNDERLINE' };
  protected readonly styleGlyphs = { bold: 'B', italic: 'I', underline: 'U' };

  protected readonly id = computed(() => String(this.row().get('uuId')?.value ?? ''));
  protected readonly label = computed(
    () => (this.row().get('description') as FormControl | null) ?? null
  );
  protected readonly moveable = computed(
    () => (this.row().get('moveable') as FormControl | null) ?? null
  );
  protected readonly resizeable = computed(
    () => (this.row().get('resizeable') as FormControl | null) ?? null
  );

  protected has(part: ExtraPropertiesPart): boolean {
    return this.parts().includes(part);
  }

  /** Whether the signer could resize this kind of field at all on the signing page. */
  protected get resizableType(): boolean {
    const type = this.fieldType;
    return !!type && RESIZABLE_TYPES.has(type);
  }

  private get fieldType(): FieldType | undefined {
    const row = this.row();
    const raw = row.get('type')?.value ?? row.get('fieldType')?.value;
    return Object.values(FieldType).includes(raw)
      ? (raw as FieldType)
      : TYPE_OF_ACTION.get(Number(raw));
  }

  protected get handler() {
    return this.bridge.handler();
  }

  protected get box(): PdfRect | null {
    return this.handler?.box(this.id()) ?? null;
  }

  protected get locked(): boolean {
    return !!this.handler?.isLocked(this.id());
  }

  protected get canLock(): boolean {
    return !!this.handler?.canToggleLock(this.id());
  }

  protected get style(): Required<RowTextStyle> {
    return readRowTextStyle(this.row());
  }

  protected summary(box: PdfRect): string {
    const r = (value: number) => Math.round(value);
    return `${r(box.x)} × ${r(box.y)} · ${r(box.width)} × ${r(box.height)}`;
  }

  protected round(value: number): number {
    return Math.round(value * 10) / 10;
  }

  protected setStyle(key: keyof RowTextStyle, value: boolean): void {
    const row = this.row();
    if (writeTextStyleToRow(row, { [key]: value })) row.markAsDirty();
  }

  protected setLocked(locked: boolean): void {
    this.handler?.setLocked(this.id(), locked);
  }

  protected setSignerRight(key: 'moveable' | 'resizeable', event: Event): void {
    this.handler?.setSignerRights(this.id(), { [key]: this.checked(event) });
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  /** The screen cancels Enter so it never submits the form, which also stops it committing a typed number. */
  protected commit(event: Event): void {
    (event.target as HTMLInputElement).blur();
  }

  protected move(axis: Axis, event: Event): void {
    const handler = this.handler;
    const current = this.box;
    const input = event.target as HTMLInputElement;
    if (!handler || !current) return;
    const type = this.fieldType;
    const next = boxWith(current, axis, input.value, !!type && SQUARE_TYPES.has(type));
    const error = next ? handler.geometryError(this.id(), next) : 'PDF_EDITOR_SIZE_ERR_NUMBER';
    this.error.set(error);
    if (error || !next) {
      input.value = String(this.round(current[axis]));
      return;
    }
    handler.applyGeometry(this.id(), next);
  }
}
