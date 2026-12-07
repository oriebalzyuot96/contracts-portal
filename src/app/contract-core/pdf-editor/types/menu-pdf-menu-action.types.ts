import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { AlignMode, type DistributeAxis } from '../pdf-arrange';

export type PdfMenuAction =
  | 'properties'
  | 'duplicate'
  | 'copy'
  | 'paste'
  | 'duplicateNext'
  | 'movePrevious'
  | 'moveNext'
  | 'delete'
  | 'copyFormat'
  | 'pasteFormat'
  | 'lock'
  | 'selectPage'
  | 'selectRecipient'
  | 'deleteSelection'
  | 'sizePosition'
  | 'matchWidth'
  | 'matchHeight'
  | 'repeatPages'
  | 'fieldsList'
  | 'drawField'
  | `toggle:${string}`
  | 'anchorFields'
  | 'textEdit'
  | 'textAdd'
  | 'textNote'
  | 'pageRotateRight'
  | 'pageRotateLeft'
  | 'pageMoveUp'
  | 'pageMoveDown'
  | 'pageDuplicate'
  | 'pageInsertBlank'
  | 'pageFlatten'
  | 'pageDelete'
  | `moveTo:${string}`
  | `align:${AlignMode}`
  | `distribute:${DistributeAxis}`
  | `recipient:${string}`
  | `add:${FieldType}`;
