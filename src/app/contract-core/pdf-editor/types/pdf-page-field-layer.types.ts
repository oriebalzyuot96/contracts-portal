import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { PdfFieldControl } from '../shared/dom-field-layer/pdf-field-view.component';
import type { PdfFieldLook } from '../models/dom-field-layer-pdf-field-look.model';

export interface PdfLayerItem {
  field: FieldInterfaceNew;
  look: PdfFieldLook;
}

export interface PdfLayerPointer {
  fieldId: string;
  control: PdfFieldControl | null;
  event: PointerEvent;
}
