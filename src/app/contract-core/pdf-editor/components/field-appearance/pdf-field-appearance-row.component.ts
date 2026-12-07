import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs';
import {
  PDF_EDITOR_EVENTS,
  PdfEditorEventBusService,
} from '../../../../shared/components/document/pdf-editor-bus/pdf-editor-event-bus.service';
import { writeAppearanceToRow } from '../../../../shared/utils/editor-field-form-sync.util';
import { fieldTypeToEditorAction } from '../../../../shared/types/enums/company/editor-document-action.enum';
import { PDF_EDITOR_FEATURES } from '../../constants/features.constants';
import { APPEARANCE_KEYS } from '../../constants/dom-field-layer.constants';
import { type FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { PdfFieldAppearanceComponent } from './pdf-field-appearance.component';

const TYPE_OF_ACTION = new Map<number, FieldType>(
  Object.entries(fieldTypeToEditorAction).map(([type, action]) => [action, type as FieldType])
);

/**
 * The Appearance section for a screen whose field settings live in a form (contract upload,
 * template creation). It reads and writes the field's form row, so Apply and saving carry the look,
 * and changes the field on the page at once through the editor's event bus (one undo step there).
 */
@Component({
  selector: 'dc-pdf-field-appearance-row',
  imports: [PdfFieldAppearanceComponent],
  template: `
    @if (offered && field(); as f) {
      <dc-pdf-field-appearance
        [field]="f"
        [lang]="lang()"
        [disabled]="disabled()"
        (changed)="apply($event)"
      />
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfFieldAppearanceRowComponent {
  /** The field's form row: it has `uuId`, `type` (the palette action), `size` and `formatting`. */
  readonly row = input<FormGroup | null | undefined>(null);
  readonly disabled = input(false);

  private readonly bus = inject(PdfEditorEventBusService);
  private readonly translate = inject(TranslateService);
  protected readonly offered = inject(PDF_EDITOR_FEATURES).fieldAppearance;
  protected readonly lang = toSignal(
    this.translate.onLangChange.pipe(
      map(event => event.lang),
      startWith(this.translate.getCurrentLang() ?? 'en')
    ),
    { initialValue: 'en' }
  );

  /** Bumped whenever the row changes, so the preview follows the form. */
  private readonly version = signal(0);

  protected readonly field = computed<FieldInterfaceNew | null>(() => {
    this.version();
    const row = this.row();
    const id = row?.get('uuId')?.value;
    if (!row || id == null || id === '') return null;
    const value = row.getRawValue() as Record<string, unknown>;
    const action = Number(value['type'] ?? value['fieldType']);
    const size = (value['size'] ?? {}) as { width?: number; height?: number };
    // The page draws the field in its recipient's colours (the row's own color / borderColor);
    // the row's formatting starts as opaque black until the field is saved, so the preview takes
    // the recipient's colours the same way and never shows a black box.
    const formatting = (value['formatting'] ?? {}) as Record<string, unknown>;
    const recipientFill = value['color'];
    const recipientEdge = value['borderColor'];
    const field: Record<string, unknown> = {
      ...value,
      formatting: {
        ...formatting,
        ...(typeof recipientFill === 'string' && recipientFill ? { color: recipientFill } : {}),
        ...(typeof recipientEdge === 'string' && recipientEdge
          ? { borderColor: recipientEdge }
          : {}),
      },
      id: String(id),
      type: TYPE_OF_ACTION.get(action) ?? FieldType.Text,
      position: { x: 0, y: 0 },
      size: { width: Number(size.width) || 160, height: Number(size.height) || 40 },
      page: 0,
    };
    return field as unknown as FieldInterfaceNew;
  });

  constructor() {
    effect(onCleanup => {
      const row = this.row();
      if (!row) return;
      const sub = row.valueChanges.subscribe(() => this.version.update(v => v + 1));
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected apply(change: Partial<FieldInterfaceNew>): void {
    const row = this.row();
    const id = row?.get('uuId')?.value;
    if (!row || id == null || id === '') return;
    const values: Record<string, string | number | undefined> = {};
    for (const key of Object.values(APPEARANCE_KEYS)) {
      if (key in change) values[key] = change[key] as string | number | undefined;
    }
    writeAppearanceToRow(row, values);
    this.version.update(v => v + 1);
    this.bus.emit(PDF_EDITOR_EVENTS.PATCH_FIELD, { id: String(id), change });
  }
}
