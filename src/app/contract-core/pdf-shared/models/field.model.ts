import { StampShape } from '../enums/stamp-shape.enum';
import { FieldType } from '../enums/field-type.enum';
export interface Formatting {
  color: string;
  borderColor: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export interface FieldInterfaceNew {
  isApproval: string;
  isRTL?: boolean;
  isMoving?: boolean;
  pageLocationUuId: string;
  id: string;
  type: FieldType;
  description?: string;
  required: boolean;
  moveable: boolean;
  resizeable: boolean;
  filledBy: string;
  immutable: boolean;
  /** Locked in the editor; saved with the field. Missing means not locked. */
  isLocked?: boolean;
  formatting?: Formatting;
  size: { width: number; height: number };
  position: { x: number; y: number };
  value: string | number | boolean | null;
  defaultValue: string;
  positionSet: boolean;
  sizeUserResized?: boolean;
  page: number;
  minHeight: number;
  minWidth: number;
  isDragAndDrop?: boolean;
  skipCollisionResolution?: boolean;
  departmentId?: string | null;
  /** Degrees clockwise, -180..180, for pictures (stamp, image); 0 or missing is upright. */
  rotation?: number;
  /** Explicit position in the Tab order (1 is first); fields without one follow in reading order. */
  tabIndex?: number;
  [key: string]:
    | string
    | number
    | boolean
    | null
    | undefined
    | FieldType
    | Formatting
    | string[]
    | { width: number; height: number }
    | { x: number; y: number };
}

export interface TextField extends FieldInterfaceNew {
  type: FieldType.Text;
  characterLimit: number;
}

export interface StampField extends FieldInterfaceNew {
  type: FieldType.Stamp;
  text: string;
  zoom: number;
  color: string;
  shape: StampShape;
}

export interface EmailField extends FieldInterfaceNew {
  type: FieldType.Email;
}

export interface InitialsField extends FieldInterfaceNew {
  type: FieldType.Initials;
}

export interface FullNameField extends FieldInterfaceNew {
  type: FieldType.FullName;
}

export interface JobTitleField extends FieldInterfaceNew {
  type: FieldType.JobTitle;
}

export interface CompanyField extends FieldInterfaceNew {
  type: FieldType.Company;
}

export interface DropdownDetails extends Omit<FieldInterfaceNew, 'options'> {
  type: FieldType.Dropdown;
  options: string[];
}

export interface RadioGroupField extends Omit<FieldInterfaceNew, 'options'> {
  type: FieldType.RadioGroup;
  options: string[];
}

export interface CheckboxField extends FieldInterfaceNew {
  type: FieldType.Checkbox;
  checked: boolean;
}

export interface HijriDateField extends FieldInterfaceNew {
  type: FieldType.HijriDate;
  format: string;
}

export interface SignDateField extends FieldInterfaceNew {
  type: FieldType.SignDate;
  format: string;
}

export interface SignatureField extends FieldInterfaceNew {
  type: FieldType.Signature;
  isSVG: boolean;
}

export interface BarcodeField extends FieldInterfaceNew {
  type: FieldType.Barcode;
}

export interface MobileField extends FieldInterfaceNew {
  type: FieldType.Mobile;
}

export interface ImageField extends FieldInterfaceNew {
  type: FieldType.Image;
  defaultLabel: string;
  isSVG: boolean;
}

export interface QrCodeField extends FieldInterfaceNew {
  type: FieldType.QrCode;
}