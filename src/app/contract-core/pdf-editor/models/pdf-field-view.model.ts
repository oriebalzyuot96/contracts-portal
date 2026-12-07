import { FieldInterfaceNew, ImageField, StampField } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { StampShape } from '@contract-core/pdf-shared/enums/stamp-shape.enum';
import { LanguageCodeEnum } from '../../../shared/types/enums/language-code.enum';

/** Dash pattern of every editable field outline. */
export const FIELD_DASH: readonly [number, number] = [6, 3];

/** Text line box: the font size is multiplied by 1.13. */
const FONT_SIZE_MULT = 1.13;
const TEXT_LINE_HEIGHT = 1.2;
const DROPDOWN_FONT_SIZE = 20;
const RADIO_ROW = 30;
const RADIO_RADIUS = 10;
const RADIO_DOT_RADIUS = 8;

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  stroke: string | null;
  dashed: boolean;
  radius: number;
  /** An explicit dash pattern from the field's own look; 'none' draws a solid edge. */
  dashArray?: string | null;
  /** Opacity of the fill alone, from the field's own look. */
  fillOpacity?: number;
  round?: boolean;
  /** Inside a nested group (radio options, clipped round stamp): approval styling skips it. */
  nested?: boolean;
}

export interface ViewText {
  x: number;
  y: number;
  width?: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  align: 'left' | 'right';
  rtl: boolean;
  nested?: boolean;
}

export interface ViewImage {
  x: number;
  y: number;
  width: number;
  height: number;
  src: string;
  isSvg: boolean;
  clipCircle?: { cx: number; cy: number; r: number };
}

export interface ViewTick {
  points: Array<[number, number]>;
}

export interface ViewTriangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Everything one field draws, in PDF points at scale 1 relative to the page, in paint
 * order. The DOM layer multiplies by zoom; nothing here depends on zoom.
 */
export interface PdfFieldView {
  boxes: ViewBox[];
  texts: ViewText[];
  images: ViewImage[];
  ticks: ViewTick[];
  triangles: ViewTriangle[];
  /** Union of everything drawn, used for hit testing and controls. */
  bounds: { x: number; y: number; width: number; height: number };
  /** Text fields grow to fit their text; the editor writes this back into `field.size`. */
  resolvedSize?: { width: number; height: number };
  imagesAboveBoxes: boolean;
}

export type MeasureText = (text: string, font: string) => number;

let measureCanvas: HTMLCanvasElement | null = null;

/** Text is measured with a 2D context `measureText` with the CSS font string. */
export const measureWithCanvas: MeasureText = (text, font) => {
  measureCanvas ??= document.createElement('canvas');
  const ctx = measureCanvas.getContext('2d');
  if (!ctx) return 0;
  ctx.font = font;
  return ctx.measureText(text).width;
};

const isArabicText = (text: string): boolean => /[؀-ۿ]/.test(text);

const fontString = (size: number, family: string, bold = false, italic = false): string =>
  `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px ${family ? `"${family}"` : 'Times New Roman'}`;

const textBlock = (
  text: string,
  size: number,
  font: string,
  measure: MeasureText
): { width: number; height: number } => {
  const lines = text.split('\n');
  const width = Math.max(0, ...lines.map(line => measure(line, font)));
  const lineHeight = size * FONT_SIZE_MULT;
  const height =
    lines.length === 1
      ? lineHeight
      : (lines.length - 1) * lineHeight * TEXT_LINE_HEIGHT + lineHeight;
  return { width: width + (text === '' ? 2 : 0), height };
};

const MIN_WRAP_WIDTH = 40;

/** Breaks `text` into lines no wider than `limit`, at spaces where it can and inside a word where it must. */
const wrapToWidth = (text: string, limit: number, font: string, measure: MeasureText): string => {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const joined = line ? `${line} ${word}` : word;
      if (measure(joined, font) <= limit) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const ch of word) {
        if (line && measure(line + ch, font) > limit) {
          lines.push(line);
          line = '';
        }
        line += ch;
      }
    }
    lines.push(line);
  }
  return lines.join('\n');
};

const fill = (field: FieldInterfaceNew): string => field.formatting?.color || 'transparent';
const stroke = (field: FieldInterfaceNew): string | null => field.formatting?.borderColor || null;
const isApproval = (field: FieldInterfaceNew): boolean => String(field.isApproval) === 'true';

const textValue = (field: FieldInterfaceNew, lang: string): string => {
  if (field.value) return String(field.value);
  const description = field.description?.trim() ?? '';
  const own = typeof field.defaultValue === 'string' ? field.defaultValue.trim() : '';
  switch (field.type) {
    case FieldType.Company:
      return own || description || 'Company';
    case FieldType.HijriDate:
      return own || description || 'Hijri Date';
    case FieldType.SignDate:
      return own || description || 'Sign Date';
    case FieldType.Initials:
      return lang === LanguageCodeEnum.Arabic ? 'التوقيع الأولي' : 'Initial';
    case FieldType.Text:
    case FieldType.Mobile:
    case FieldType.FullName:
    case FieldType.Email:
    case FieldType.JobTitle:
      return own || description;
    default:
      return description || 'Unknown';
  }
};

export const TEXT_FIELD_TYPES: ReadonlySet<FieldType> = new Set([
  FieldType.Text,
  FieldType.FullName,
  FieldType.Email,
  FieldType.Company,
  FieldType.JobTitle,
  FieldType.HijriDate,
  FieldType.SignDate,
  FieldType.Mobile,
]);

const emptyView = (): PdfFieldView => ({
  boxes: [],
  texts: [],
  images: [],
  ticks: [],
  triangles: [],
  bounds: { x: 0, y: 0, width: 0, height: 0 },
  imagesAboveBoxes: true,
});

const textField = (
  field: FieldInterfaceNew,
  lang: string,
  measure: MeasureText,
  maxWidth?: number
): PdfFieldView => {
  const view = emptyView();
  const x = field.position.x | 0;
  const y = field.position.y | 0;
  let value = textValue(field, lang);
  let arabic = isArabicText(value) || !!field.isRTL;
  const mixed = /[a-zA-Z]/.test(value) && /[؀-ۿ]/.test(value);
  const family = field.formatting?.fontFamily ?? (arabic ? 'Arial' : 'Almarai');
  const size = field.formatting?.fontSize ?? 20;
  const bold = !!field.formatting?.bold;
  const italic = !!field.formatting?.italic;
  const font = fontString(size, family, bold, italic);
  const wrapPad = isArabicText(value) || field.isRTL ? 0 : 20;
  let natural = textBlock(value, size, font, measure);
  if (maxWidth && natural.width + wrapPad > maxWidth) {
    value = wrapToWidth(value, Math.max(MIN_WRAP_WIDTH, maxWidth - wrapPad), font, measure);
    natural = textBlock(value, size, font, measure);
  }
  const userWidth = field.size?.width > 0 ? field.size.width : 0;
  const pad = arabic ? 0 : 20;
  const naturalOuter = natural.width + pad;
  const wanted = userWidth > 0 ? Math.max(userWidth, naturalOuter) : naturalOuter;
  const width = maxWidth ? Math.min(wanted, Math.max(maxWidth, MIN_WRAP_WIDTH)) : wanted;
  const height =
    field.size?.height > 0 ? Math.max(field.size.height, natural.height) : natural.height;
  if (mixed) arabic = true;

  view.boxes.push({
    x,
    y,
    width,
    height,
    fill: fill(field),
    stroke: field.formatting?.borderColor ?? 'black',
    dashed: !(field.isApproval && field.defaultValue),
    radius: 2,
  });
  view.texts.push({
    x,
    y,
    width: userWidth > 0 && userWidth >= naturalOuter ? Math.min(userWidth, width) : natural.width,
    text: value,
    fontSize: size,
    fontFamily: family,
    bold,
    italic,
    underline: false,
    color: 'black',
    align: arabic ? 'right' : 'left',
    rtl: arabic,
  });
  view.resolvedSize = { width, height };
  return view;
};

const checkbox = (field: FieldInterfaceNew): PdfFieldView => {
  const view = emptyView();
  const x = field.position.x | 0;
  const y = field.position.y | 0;
  const side = field.size ? field.size.width : 20;
  view.boxes.push({
    x,
    y,
    width: side,
    height: side,
    fill: fill(field),
    stroke: stroke(field),
    dashed: true,
    radius: 0,
  });
  if ((field as FieldInterfaceNew & { checked?: boolean }).checked) {
    view.ticks.push({
      points: [
        [x + side * 0.2, y + side * 0.5],
        [x + side * 0.4, y + side * 0.7],
        [x + side * 0.8, y + side * 0.3],
      ],
    });
  }
  return view;
};

const dropdown = (field: FieldInterfaceNew, measure: MeasureText): PdfFieldView => {
  const view = emptyView();
  const x = field.position.x | 0;
  const y = field.position.y | 0;
  const value = (field.defaultValue as string | undefined) ?? 'Dropdown';
  const block = textBlock(value, DROPDOWN_FONT_SIZE, fontString(DROPDOWN_FONT_SIZE, ''), measure);
  const width = block.width + 50;
  view.boxes.push({
    x,
    y,
    width,
    height: block.height,
    fill: fill(field),
    stroke: stroke(field),
    dashed: true,
    radius: 0,
  });
  view.texts.push({
    x,
    y,
    text: value,
    fontSize: DROPDOWN_FONT_SIZE,
    fontFamily: '',
    bold: false,
    italic: false,
    underline: false,
    color: 'black',
    align: 'left',
    rtl: false,
  });
  // The 10x8 triangle 180° about its top-left anchor.
  view.triangles.push({ x: x + width - 15, y: y + block.height / 2 - 3, width: 10, height: 8 });
  view.imagesAboveBoxes = false;
  return view;
};

const radioGroup = (field: FieldInterfaceNew): PdfFieldView => {
  const view = emptyView();
  const x = field.position.x | 0;
  let y = field.position.y | 0;
  const options = ((field as FieldInterfaceNew & { options?: string[] }).options ?? []) as string[];
  const selected = (field.defaultValue as string | undefined) ?? '';
  const formatting = field.formatting;
  for (const option of options) {
    view.boxes.push({
      x,
      y,
      width: RADIO_RADIUS * 2,
      height: RADIO_RADIUS * 2,
      fill: fill(field),
      stroke: stroke(field),
      dashed: true,
      radius: RADIO_RADIUS,
      nested: true,
      round: true,
    });
    if (option === selected) {
      view.boxes.push({
        x: x + 2,
        y: y + 2,
        width: RADIO_DOT_RADIUS * 2,
        height: RADIO_DOT_RADIUS * 2,
        fill: formatting?.borderColor || 'transparent',
        stroke: stroke(field),
        dashed: false,
        radius: RADIO_DOT_RADIUS,
        nested: true,
        round: true,
      });
    }
    view.texts.push({
      x: x + 30,
      nested: true,
      y: y + 3,
      text: option,
      fontSize: formatting ? formatting.fontSize : 20,
      fontFamily: formatting ? formatting.fontFamily : '',
      bold: !!formatting?.bold,
      italic: !!formatting?.italic,
      underline: formatting?.underline === true,
      color: formatting?.color || 'black',
      align: 'left',
      rtl: false,
    });
    y += RADIO_ROW;
  }
  return view;
};

const imageLabel = (field: FieldInterfaceNew, arabic: boolean): string => {
  const description = field.description?.trim() ?? '';
  switch (field.type) {
    case FieldType.Signature:
      return description || (arabic ? 'توقيع' : 'Signature');
    case FieldType.Barcode:
      return description || 'Barcode';
    case FieldType.Initials:
      return description || (arabic ? 'التوقيع الأولي' : 'Initial');
    case FieldType.QrCode:
      return description || (arabic ? 'رمز الاستجابة السريعة' : 'QR Code');
    case FieldType.Image: {
      if (description) return description;
      const defaultLabel = String((field as ImageField).defaultLabel ?? '');
      const lower = defaultLabel.toLowerCase();
      if (lower.includes('initial')) return arabic ? 'التوقيع الأولي' : 'Initial';
      if (lower.includes('signature')) return arabic ? 'توقيع' : 'Signature';
      return defaultLabel;
    }
    default:
      return '';
  }
};

/** Placeholder labels are left-anchored at x+1 even in RTL: the text width is reset. */
const placeholderText = (
  label: string,
  x: number,
  y: number,
  boxHeight: number,
  size: number,
  family: string,
  arabic: boolean,
  field: FieldInterfaceNew
): ViewText => ({
  x: x + 1,
  y: y + Math.max(0, (boxHeight - size * 1.2) / 2),
  text: label,
  fontSize: size,
  fontFamily: family,
  bold: !!field.formatting?.bold,
  italic: !!field.formatting?.italic,
  underline: false,
  color: 'black',
  align: 'left',
  rtl: arabic,
});

const containedImage = (
  src: string,
  isSvg: boolean,
  natural: { width: number; height: number } | undefined,
  box: { x: number; y: number; width: number; height: number },
  align: 'start' | 'end' | 'center'
): ViewImage => {
  const iw = natural?.width || box.width;
  const ih = natural?.height || box.height;
  const scale = Math.min(box.width / iw, box.height / ih);
  const width = iw * scale;
  const height = ih * scale;
  const x =
    align === 'end'
      ? box.x + box.width - width
      : align === 'center'
        ? box.x + (box.width - width) / 2
        : box.x;
  return { x, y: box.y + (box.height - height) / 2, width, height, src, isSvg };
};

const imageField = (
  field: FieldInterfaceNew,
  lang: string,
  natural: { width: number; height: number } | undefined
): PdfFieldView => {
  const view = emptyView();
  const x = field.position.x | 0;
  const y = field.position.y | 0;
  const width = field.size.width > 0 ? field.size.width : 0;
  const height = field.size.height;
  const value = typeof field.defaultValue === 'string' ? field.defaultValue : '';
  const arabic = lang === LanguageCodeEnum.Arabic || isArabicText(value) || !!field.isRTL;

  if (value) {
    view.boxes.push({
      x,
      y,
      width,
      height,
      fill: fill(field),
      stroke: field.formatting?.borderColor ?? 'black',
      dashed: !(field.isApproval && field.defaultValue),
      radius: 2,
    });
    view.images.push(
      containedImage(
        value,
        !!(field as ImageField).isSVG,
        natural,
        { x, y, width, height },
        arabic ? 'end' : 'start'
      )
    );
    return view;
  }

  let size = field.formatting?.fontSize ?? 20;
  if (field.type === FieldType.QrCode && arabic) {
    if (field.size.width < 40) size = 4;
    else if (field.size.width < 90) size = 5;
  }
  const family = field.formatting?.fontFamily ?? (arabic ? 'Arial' : 'Almarai');
  view.boxes.push({
    x,
    y,
    width: width - 1,
    height,
    fill: fill(field),
    stroke: stroke(field),
    dashed: true,
    radius: 0,
  });
  view.texts.push(
    placeholderText(imageLabel(field, arabic), x, y, height, size, family, arabic, field)
  );
  return view;
};

const stampField = (
  raw: FieldInterfaceNew,
  lang: string,
  natural: { width: number; height: number } | undefined
): PdfFieldView => {
  const field = raw as StampField;
  const shape = typeof field.shape === 'number' ? StampShape.Rectangle : field.shape;
  const view = emptyView();
  const x = field.position.x | 0;
  const y = field.position.y | 0;
  const width = field.size.width > 0 ? field.size.width : 0;
  const height = field.size.height;
  const value = typeof field.defaultValue === 'string' ? field.defaultValue : '';
  const shapeFill = value ? 'transparent' : fill(field);
  const shapeHeight = shape === StampShape.Rectangle ? height : width;
  const shapeBox: ViewBox =
    shape === StampShape.Circle
      ? {
          x,
          y,
          width,
          height: width,
          fill: shapeFill,
          stroke: stroke(field),
          dashed: true,
          radius: width / 2,
          round: true,
        }
      : {
          x,
          y,
          width: width - 1,
          height: shape === StampShape.Square ? width - 1 : height,
          fill: shapeFill,
          stroke: stroke(field),
          dashed: true,
          radius: 0,
        };

  if (value) {
    // The border is drawn above a rectangular stamp's image, and the image sits one stroke inside
    // it, so all four borders stay whole.
    const frame =
      shape === StampShape.Circle
        ? { x, y, width, height: shapeHeight }
        : {
            x: x + STROKE,
            y: y + STROKE,
            width: Math.max(0, shapeBox.width - 2 * STROKE),
            height: Math.max(0, shapeBox.height - 2 * STROKE),
          };
    const image = containedImage(value, false, natural, frame, 'center');
    if (shape === StampShape.Circle) {
      image.clipCircle = { cx: x + width / 2, cy: y + width / 2, r: width / 2 };
      if (isApproval(field)) {
        view.boxes.push({ ...shapeBox, fill: 'transparent', radius: 0, round: false });
      }
      view.boxes.push({ ...shapeBox, nested: true });
      view.imagesAboveBoxes = false;
    } else {
      view.boxes.push(shapeBox);
      view.imagesAboveBoxes = false;
    }
    view.images.push(image);
    return view;
  }

  const arabic =
    lang === LanguageCodeEnum.Arabic ||
    isArabicText(field.text || field.description || '') ||
    !!field.isRTL;
  const label = field.text?.trim() || field.description?.trim() || (arabic ? 'ختم' : 'Stamp');
  const size = field.formatting?.fontSize ?? 20;
  const family = field.formatting?.fontFamily ?? (arabic ? 'Arial' : 'Almarai');
  if (shape === StampShape.Circle) {
    view.boxes.push({ ...shapeBox, fill: fill(field), radius: 0, round: false });
  }
  view.boxes.push(shapeBox);
  view.texts.push(placeholderText(label, x, y, shapeHeight, size, family, arabic, field));
  return view;
};

/** The 1-unit stroke counts in every object's bounds, hence the +1. */
const STROKE = 1;

/**
 * Bounds of the field as one group: everything drawn, text included
 * (radio labels can be wider than the circles), each piece one stroke wider.
 */
const unionBounds = (view: PdfFieldView, measure: MeasureText): PdfFieldView['bounds'] => {
  const rects = [
    ...view.boxes,
    ...view.images,
    ...view.triangles,
    ...view.texts.map(t => {
      const font = fontString(t.fontSize, t.fontFamily, t.bold, t.italic);
      const lines = t.text.split('\n');
      return {
        x: t.x,
        y: t.y,
        width: t.width ?? Math.max(0, ...lines.map(l => measure(l, font))),
        height: t.fontSize * FONT_SIZE_MULT * lines.length,
      };
    }),
  ].map(r => ({ x: r.x, y: r.y, width: r.width + STROKE, height: r.height + STROKE }));
  if (!rects.length) return { x: 0, y: 0, width: 0, height: 0 };
  const minX = Math.min(...rects.map(r => r.x));
  const minY = Math.min(...rects.map(r => r.y));
  const maxX = Math.max(...rects.map(r => r.x + r.width));
  const maxY = Math.max(...rects.map(r => r.y + r.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
};

/** Field types whose value is an image source; any other value is text and must never be loaded as an image. */
export const IMAGE_VALUE_FIELD_TYPES: ReadonlySet<FieldType> = new Set([
  FieldType.Stamp,
  FieldType.Signature,
  FieldType.Initials,
  FieldType.Image,
  FieldType.Barcode,
  FieldType.QrCode,
]);

/**
 * Builds the drawing of one field.
 * `natural` is the decoded image size for filled image and stamp fields.
 */
export function buildPdfFieldView(
  field: FieldInterfaceNew,
  lang: string,
  measure: MeasureText = measureWithCanvas,
  natural?: { width: number; height: number },
  maxWidth?: number
): PdfFieldView {
  let view: PdfFieldView;
  if (TEXT_FIELD_TYPES.has(field.type)) {
    view = textField(field, lang, measure, maxWidth);
  } else {
    switch (field.type) {
      case FieldType.Checkbox:
        view = checkbox(field);
        break;
      case FieldType.Dropdown:
        view = dropdown(field, measure);
        break;
      case FieldType.RadioGroup:
        view = radioGroup(field);
        break;
      case FieldType.Stamp:
        view = stampField(field, lang, natural);
        break;
      case FieldType.Signature:
      case FieldType.Initials:
      case FieldType.Image:
      case FieldType.Barcode:
      case FieldType.QrCode:
        view = imageField(field, lang, natural);
        break;
      default:
        view = emptyView();
    }
  }
  view.bounds = unionBounds(view, measure);
  return view;
}
