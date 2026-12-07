import { DetectedField } from '../../../../../contract-core/pdf-editor/models/detected-field.model';
import { FieldInterfaceNew } from '../../../../../contract-core/pdf-shared/models/field.model';
import { generateUUID } from '../../../../../shared/utils/uuid';

export interface FieldOwner {
  /** The `filledBy` the editor matches recipients on: 'self' or the recipient's id number. */
  filledBy: string;
  color: string;
  background: string;
  required: boolean;
}

/** A field for a box drawn (or a suggestion accepted) in the PDF editor, owned by one recipient. */
export function newPdfField(found: DetectedField, owner: FieldOwner): FieldInterfaceNew {
  const id = generateUUID();
  return {
    id,
    uuId: id,
    pageLocationUuId: id,
    isApproval: '',
    type: found.type,
    page: found.page,
    position: { x: found.x, y: found.y },
    size: { width: found.width, height: found.height },
    positionSet: true,
    minWidth: 0,
    minHeight: 0,
    required: owner.required,
    moveable: true,
    resizeable: true,
    immutable: false,
    filledBy: owner.filledBy,
    value: '',
    defaultValue: '',
    color: owner.background,
    borderColor: owner.color,
    formatting: {
      // The editor fills the field box with this colour.
      color: owner.background,
      borderColor: owner.color,
      fontFamily: 'Almarai',
      fontSize: 12,
      bold: false,
      italic: false,
      underline: false,
    },
  };
}
