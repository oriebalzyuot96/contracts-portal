import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { StampShape } from '@contract-core/pdf-shared/enums/stamp-shape.enum';

export const pdfTextFile = {
  textField: {
    type: FieldType.Text,
    id: 'textfield',
    characterLimit: 255,
    description: 'TextField',
    filledBy: '',
    required: true,
    defaultValue: '',
    moveable: true,
    sizeable: true,
    minWidth: 105,
    minHeight: 50,
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    size: {
      width: 105,
      height: 50,
    },
    position: {
      x: 20,
      y: 100,
    },
    page: 0,
  },
  signatureField: {
    type: FieldType.Signature,
    id: 'signatureField',
    description: 'Signature Field',
    filledBy: '',
    required: true,
    defaultValue: '',
    moveable: true,
    sizeable: true,
    minWidth: 96,
    minHeight: 48,
    size: {
      width: 120,
      height: 60,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 1,
  },
  initialField: {
    type: FieldType.Initials,
    id: 'initialField',
    description: 'Initial Field',
    filledBy: '',
    required: true,
    defaultValue: '',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  dropDownField: {
    type: FieldType.Dropdown,
    id: 'dropDownField',
    description: 'DropDown Field',
    options: ['option1', 'option2'],
    defaultValue: 'option1',
    filledBy: '',
    required: true,
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  stampField: {
    type: FieldType.Stamp,
    zoom: 1,
    color: '#000000',
    shape: StampShape.Rectangle,
    id: 'stampField',
    description: 'Stamp Field',
    filledBy: '',
    required: true,
    defaultValue: 'Stamp',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  checkBoxField: {
    type: FieldType.Checkbox,
    id: 'checkBoxField',
    checked: true,
    description: 'CheckBox Field',
    filledBy: '',
    required: true,
    defaultValue: 'CheckBox',
    moveable: true,
    sizeable: true,
    minWidth: 20,
    minHeight: 20,
    size: {
      width: 20,
      height: 20,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  emailField: {
    type: FieldType.Email,
    id: 'emailField',
    description: 'Email Field',
    filledBy: '',
    required: true,
    defaultValue: 'Email',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    size: {
      width: 100,
      height: 50,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  mobileField: {
    type: FieldType.Mobile,
    id: 'mobileField',
    description: 'Mobile Field',
    filledBy: '',
    required: true,
    defaultValue: 'Mobile',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  radioField: {
    type: FieldType.RadioGroup,
    id: 'radioField',
    options: ['option1', 'option2'],
    description: 'Radio Field',
    filledBy: '',
    required: true,
    defaultValue: 'Radio',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  barCodeField: {
    type: FieldType.Barcode,
    id: 'barCodeField',
    description: 'BarCode Field',
    filledBy: '',
    required: true,
    defaultValue: '',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  qrCodeField: {
    type: FieldType.QrCode,
    id: 'qrCodeField',
    description: 'QR Code Field',
    filledBy: '',
    color: '#000000',
    required: true,
    defaultValue: '',
    moveable: true,
    sizeable: true,
    size: {
      width: 60,
      height: 60,
    },
    minWidth: 44,
    minHeight: 44,
    formatting: {
      background: { color: '#FFFFFF' },
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  signDateField: {
    type: FieldType.SignDate,
    id: 'signDateFiled',
    description: 'SignDate Filed',
    filledBy: '',
    required: true,
    defaultValue: 'SignDate',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  hijriDateField: {
    type: FieldType.HijriDate,
    id: 'hijriDateField',
    description: 'HijriDate Field',
    filledBy: '',
    required: true,
    defaultValue: 'HijriDate',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  companyField: {
    type: FieldType.Company,
    id: 'companyField',
    description: 'Company Field',
    filledBy: '',
    required: true,
    defaultValue: 'Company',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  fullNameField: {
    type: FieldType.FullName,
    id: 'fullNameField',
    description: 'FullName Field',
    filledBy: '',
    required: true,
    defaultValue: 'FullName',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  jobTitleField: {
    type: FieldType.JobTitle,
    id: 'jobTitleField',
    description: 'JobTitle Field',
    filledBy: '',
    required: true,
    defaultValue: 'JobTitle',
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: '#00ff00',
      borderColor: '#000000',
      fontFamily: 'Almarai',
      fontSize: 22,
      bold: false,
      italic: false,
      underlined: false,
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  imageField: {
    type: FieldType.Image,
    id: 'imageField',
    description: 'Image Field',
    filledBy: 'aftab@octek.co',
    required: true,
    defaultValue:
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="blue" /></svg>',
    isSVG: true,
    moveable: true,
    sizeable: true,
    minWidth: 100,
    minHeight: 50,
    size: {
      width: 100,
      height: 50,
    },
    formatting: {
      color: 'rgba(110, 209, 249, 0.1)',
      borderColor: 'rgba(110, 209, 249, 1)',
    },
    position: {
      x: 20,
      y: 200,
    },
    page: 0,
  },
  Arabic: {
    horizontal: 'أفقي',
    vertical: 'عمودي',
    format: 'تصميم',
    width: 'عرض',
    height: 'الطول',
    left: 'اليسار',
    top: 'رأس',
    sizeAndPosition: 'الحجم والموقف',
    cancel: 'يلغي',
    add: 'يضيف',
    update: 'تحديث',
    delete: 'يمسح',
    remove: 'يزيل',
    label: 'ملصق',
    option: 'خيار',
    font: 'الخط',
    size: 'مقاس',
    color: 'لون',
    background: 'خلفية',
    border: 'حدود',
    ok: 'نعم',
    previous: 'سابق',
    next: 'التالي',
    undo: 'الغاء التحميل',
    redo: 'إعادة',
    text: 'kasdkfald',
    textField: 'حقل النص',
    dropdown: 'منسدلة',
    Dropdown: 'منسدلة',
    checkbox: 'خانة الاختيار',
    radioGroup: 'زر الراديو',
    yes: 'نعم',
    no: 'لا',
    required: 'مطلوب',
    fillingOptions: 'خيارات التعبئة',
    options: 'خيارات',
    axis: 'محور',
    title: 'عنوان',
    addField: 'إضافة حقل',
    filledBy: 'مزود',
    self: 'الذات',
    beneficiary: 'المستفيد',
    initials: 'الأحرف الأولى',
    Initials: 'الأحرف الأولى',
    eSignature: 'التوقيع الإلكتروني',
    digitalSignature: 'التوقيعات الرقمية',
    lines: 'خطوط',
    document: 'وثيقة',
    photo: 'صورة',
    attachment: 'مرفق',
    attachmentType: 'نوع المرفق',
    maxFileSize: 'حجم الملف الأقصى',
  },
  English: {
    horizontal: 'Horizontal',
    vertical: 'Vertical',
    format: 'Format',
    width: 'Width',
    height: 'Height',
    left: 'Left',
    top: 'Top',
    sizeAndPosition: 'Size & Position',
    cancel: 'Cancel',
    add: 'Add',
    update: 'Update',
    delete: 'Delete',
    remove: 'Remove',
    label: 'Label',
    option: 'Option',
    font: 'Font',
    size: 'Size',
    color: 'Color',
    background: 'Background',
    border: 'Border',
    ok: 'OK',
    previous: 'Previous',
    next: 'Next',
    undo: 'Undo',
    redo: 'Redo',
    text: 'Text',
    textField: 'Text Field',
    dropdown: 'Dropdown',
    checkbox: 'Checkbox',
    radioGroup: 'Radio Group',
    yes: 'Yes',
    no: 'No',
    required: 'Required',
    fillingOptions: 'Filling Options',
    options: 'Options',
    axis: 'Axis',
    title: 'Title',
    addField: 'Add Field',
    filledBy: 'Filled By',
    self: 'Self',
    beneficiary: 'Beneficiary',
    initials: 'Initials',
    Initials: 'Initials',
    eSignature: 'E-Signature',
    digitalSignature: 'Digital Signature',
    lines: 'Lines',
    document: 'Document',
    photo: 'Photo',
    attachment: 'Attachment',
    Attachment: 'Attachment',
    attachmentType: 'Attachment Type',
    maxFileSize: 'Max. File Size',
  },
};

const LEGACY_FONT_SIZE_FIELD_TYPES = new Set<FieldType>([
  FieldType.Text,
  FieldType.FullName,
  FieldType.Email,
  FieldType.Company,
  FieldType.JobTitle,
  FieldType.HijriDate,
  FieldType.SignDate,
  FieldType.Mobile,
  FieldType.Dropdown,
  FieldType.RadioGroup,
]);

const PRESET_SIZE_EPS = 0.5;

export function getPdfViewerPresetFieldSize(fieldType: FieldType): { width: number; height: number } | null {
  const p = pdfTextFile;
  const fieldMap: Partial<Record<FieldType, { size?: { width: number; height: number } }>> = {
    [FieldType.Text]: p.textField,
    [FieldType.Dropdown]: p.dropDownField,
    [FieldType.Email]: p.emailField,
    [FieldType.Mobile]: p.mobileField,
    [FieldType.RadioGroup]: p.radioField,
    [FieldType.SignDate]: p.signDateField,
    [FieldType.HijriDate]: p.hijriDateField,
    [FieldType.Company]: p.companyField,
    [FieldType.FullName]: p.fullNameField,
    [FieldType.JobTitle]: p.jobTitleField,
  };
  const def = fieldMap[fieldType];
  const s = def?.size;
  if (s == null || typeof s.width !== 'number' || typeof s.height !== 'number') {
    return null;
  }
  return { width: s.width, height: s.height };
}

function fieldSizeMatchesPdfPreset(field: FieldInterfaceNew, preset: { width: number; height: number }): boolean {
  const w = Number(field.size?.width);
  const h = Number(field.size?.height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return false;
  }
  return (
    Math.abs(w - preset.width) < PRESET_SIZE_EPS && Math.abs(h - preset.height) < PRESET_SIZE_EPS
  );
}

export function applyLegacyZeroZeroFieldSize(field: FieldInterfaceNew): boolean {
  const type = field.type;

  if (!LEGACY_FONT_SIZE_FIELD_TYPES.has(type as FieldType)) {
    return false;
  }
  if (field.sizeUserResized) {
    return false;
  }
  if (field.formatting == null) {
    return false;
  }
  const rawFontSize = field.formatting.fontSize;
  if (rawFontSize === undefined || rawFontSize === null) {
    return false;
  }
  const fontSize = Number(rawFontSize);
  if (!Number.isFinite(fontSize) || fontSize <= 0) {
    return false;
  }

  if (!field.size) {
    field.size = { width: 0, height: 0 };
  } else if (typeof field.size !== 'object' || Array.isArray(field.size)) {
    field.size = { width: 0, height: 0 };
  }

  const w = Number(field.size.width);
  const h = Number(field.size.height);
  const bothZeroOrInvalid =
    (!Number.isFinite(w) || w <= 0) && (!Number.isFinite(h) || h <= 0);
  const preset = getPdfViewerPresetFieldSize(type as FieldType);
  const matchesPreset = preset != null && fieldSizeMatchesPdfPreset(field, preset);

  if (!bothZeroOrInvalid && !matchesPreset) {
    return false;
  }

  const calculatedWidth = fontSize * 0.5 * (field.defaultValue?.length || 0);
  field.size.width = Math.max(calculatedWidth, 100);
  field.size.width = Math.min(field.size.width, 500);
  field.size.height = Number(field.formatting.fontSize);

  return true;
}

export function getPdfViewerDefaultResizeMinimums(fieldType: FieldType): { minW: number; minH: number } {
  const p = pdfTextFile;

  const fieldMap: Record<string, { minWidth?: number; minHeight?: number; size?: { width: number; height: number } }> = {
    [FieldType.Text]:       p.textField,
    [FieldType.Signature]:  p.signatureField,
    [FieldType.Initials]:   p.initialField,
    [FieldType.Dropdown]:   p.dropDownField,
    [FieldType.Stamp]:      p.stampField,
    [FieldType.Checkbox]:   p.checkBoxField,
    [FieldType.Email]:      p.emailField,
    [FieldType.Mobile]:     p.mobileField,
    [FieldType.RadioGroup]: p.radioField,
    [FieldType.Barcode]:    p.barCodeField,
    [FieldType.QrCode]:     p.qrCodeField,
    [FieldType.SignDate]:   p.signDateField,
    [FieldType.HijriDate]:  p.hijriDateField,
    [FieldType.Company]:    p.companyField,
    [FieldType.FullName]:   p.fullNameField,
    [FieldType.JobTitle]:   p.jobTitleField,
    [FieldType.Image]:      p.imageField,
  };

  const def = fieldMap[fieldType];
  if (!def) return { minW: 40, minH: 24 };

  return {
    minW: def.minWidth ?? def.size?.width ?? 40,
    minH: def.minHeight ?? def.size?.height ?? 24,
  };
}

export interface NumberOfPagesChangedEvent extends CustomEvent {
  detail: {
    numberOfPages: number;
  };
}
