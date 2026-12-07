/**
 * Builders for notes, text, text markup, stamps and links, with generated appearances. Text and
 * stamps on a rotated page are drawn turned against the page's /Rotate, so they read upright.
 */
import type { PdfDocument } from '../document';
import { rgb } from '../graphics';
import { PdfName, PdfNumber, PdfString } from '../objects';
import type { Rect } from '../page';
import { attach, baseDict, bbox, n, opacityResources, textFont } from './annotation-base';
import type {
  AnnotationInfo,
  FreeTextOptions,
  LinkOptions,
  Quad,
  StampOptions,
  TextMarkupOptions,
  TextMarkupSubtype,
  TextNoteOptions,
} from '../types/interactive-annotations.types';
import { quarterTurn, rotationMatrix, wrapText } from './appearance';
import { buildDestination } from './destinations';
import { AnnotationFlag } from '../enums/interactive-annotation-flag.enum';
import { AnnotationSubtype } from '../enums/interactive-annotation-subtype.enum';
import { LinkHighlight } from '../enums/interactive-link-highlight.enum';
import { StampIcon } from '../enums/interactive-stamp-icon.enum';
import { TextAlignment } from '../enums/interactive-text-alignment.enum';
import { TextNoteIcon } from '../enums/interactive-text-note-icon.enum';
import { WidgetRotation } from '../enums/interactive-widget-rotation.enum';
import {
  assertSafeUri,
  colorComponents,
  hasAnnotationFlag,
  fillOpFor,
  formXObject,
  strokeOpFor,
} from './shared';
import type { UprightBox } from '../models/interactive-upright-box.model';

const POPUP_SIZE = { width: 200, height: 100 };

/** A sticky note at (x, y), its icon 20 points square, with a pop-up window unless `popup` is false. */
export function addTextNote(
  doc: PdfDocument,
  pageIndex: number,
  options: TextNoteOptions
): AnnotationInfo {
  const rect = { x: options.x, y: options.y, width: 20, height: 20 };
  const color = options.color ?? rgb(1, 0.82, 0);
  const context = doc.context;
  const dict = baseDict(doc, pageIndex, AnnotationSubtype.Text, rect, { ...options, color });
  dict.set('Name', PdfName.of(options.icon ?? TextNoteIcon.Note));
  dict.set('Open', context.obj(options.open ?? false));
  const ops = [
    fillOpFor(colorComponents(color))!,
    '0 G 0.6 w',
    `${n(rect.x + 1)} ${n(rect.y + 1)} 18 18 re B`,
    ...[14, 10, 6].map(
      dy => `${n(rect.x + 4)} ${n(rect.y + dy)} m ${n(rect.x + 16)} ${n(rect.y + dy)} l S`
    ),
  ];
  dict.set('AP', context.obj({ N: formXObject(context, bbox(rect), ops.join('\n')) }));
  const info = attach(doc, pageIndex, dict);
  if (options.popup !== false) {
    const page = doc.getPage(pageIndex).getSize();
    const popupRect =
      typeof options.popup === 'object'
        ? options.popup
        : {
            x: Math.min(rect.x + rect.width, page.width - POPUP_SIZE.width),
            y: Math.max(0, rect.y + rect.height - POPUP_SIZE.height),
            ...POPUP_SIZE,
          };
    const popup = baseDict(doc, pageIndex, AnnotationSubtype.Popup, popupRect, { flags: 0 }, false);
    popup.delete('NM');
    popup.set('Parent', info.ref!);
    popup.set('Open', context.obj(options.open ?? false));
    dict.set('Popup', attach(doc, pageIndex, popup).ref!);
  }
  return info;
}
/**
 * The box to draw in so the appearance reads upright on a page turned by /Rotate. NoRotate
 * annotations are kept upright by the viewer itself and are drawn unturned.
 */
function uprightBox(
  doc: PdfDocument,
  pageIndex: number,
  rect: Rect,
  flags = AnnotationFlag.Print
): UprightBox {
  const noRotate = hasAnnotationFlag(flags, AnnotationFlag.NoRotate);
  const rotation = noRotate
    ? WidgetRotation.None
    : quarterTurn(doc.getPage(pageIndex).getRotation().angle);
  const swapped = rotation === WidgetRotation.Quarter || rotation === WidgetRotation.ThreeQuarters;
  return {
    width: swapped ? rect.height : rect.width,
    height: swapped ? rect.width : rect.height,
    matrix: rotationMatrix(rotation),
    rotation,
  };
}

/** Text written directly on the page (a FreeText annotation), wrapped to the rectangle. */
export function addFreeText(
  doc: PdfDocument,
  pageIndex: number,
  options: FreeTextOptions
): AnnotationInfo {
  const context = doc.context;
  const size = options.fontSize ?? 12;
  const textColor = fillOpFor(colorComponents(options.textColor ?? rgb(0, 0, 0)))!;
  const font = textFont(doc, options.font, options.text.replace(/\s/g, ''));
  const box = uprightBox(doc, pageIndex, options.rect, options.flags);
  const dict = baseDict(doc, pageIndex, AnnotationSubtype.FreeText, options.rect, {
    ...options,
    contents: options.contents ?? options.text,
  });
  dict.set('DA', PdfString.of(`/Helv ${n(size)} Tf ${textColor}`));
  if (box.rotation !== WidgetRotation.None) dict.set('Rotate', PdfNumber.of(box.rotation));
  const rtl = font.isRightToLeft(options.text);
  const q = options.alignment ?? (rtl ? TextAlignment.Right : TextAlignment.Left);
  if (q !== TextAlignment.Left) dict.set('Q', PdfNumber.of(q));
  const bw = options.borderWidth ?? 0;
  dict.set('BS', context.obj({ W: bw, S: 'S' }));
  const { res, op } = opacityResources(doc, options.opacity);
  res.set('Font', context.obj({ F0: font.resource }));
  const { width: w, height: h } = box;
  const ops: string[] = op ? [op] : [];
  if (options.color)
    ops.push(fillOpFor(colorComponents(options.color))!, `0 0 ${n(w)} ${n(h)} re f`);
  if (bw > 0)
    ops.push(`${n(bw)} w 0 G`, `${n(bw / 2)} ${n(bw / 2)} ${n(w - bw)} ${n(h - bw)} re S`);
  const step = ((font.ascent - font.descent) / 1000) * size;
  let y = h - bw - 2 - (font.ascent / 1000) * size;
  ops.push('BT', textColor, `/F0 ${n(size)} Tf`);
  for (const line of wrapText(options.text, font, size, w - 2 * bw - 4)) {
    if (y < 0) break;
    const lineWidth = font.widthOfTextAtSize(line, size);
    const x =
      q === TextAlignment.Center
        ? (w - lineWidth) / 2
        : q === TextAlignment.Right
          ? w - bw - 2 - lineWidth
          : bw + 2;
    ops.push(`1 0 0 1 ${n(x)} ${n(y)} Tm`, font.show(line, size, rtl));
    y -= step;
  }
  ops.push('ET');
  dict.set(
    'AP',
    context.obj({ N: formXObject(context, [0, 0, w, h], ops.join('\n'), res, box.matrix) })
  );
  const info = attach(doc, pageIndex, dict);
  font.finalize?.();
  return info;
}

export function quadFromRect(rect: Rect): Quad {
  const { x, y, width: w, height: h } = rect;
  return [x, y + h, x + w, y + h, x, y, x + w, y];
}

const MARKUP_COLORS = {
  [AnnotationSubtype.Highlight]: rgb(1, 1, 0),
  [AnnotationSubtype.Underline]: rgb(0, 0.6, 0),
  [AnnotationSubtype.StrikeOut]: rgb(1, 0, 0),
  [AnnotationSubtype.Squiggly]: rgb(1, 0, 0),
};

function markupOps(type: TextMarkupSubtype, q: Quad): string[] {
  const [ulx, uly, urx, ury, llx, lly, lrx, lry] = q;
  const height = Math.hypot(ulx - llx, uly - lly);
  const width = Math.max(0.5, height / 14);
  if (type === AnnotationSubtype.Highlight) {
    return [
      `${n(llx)} ${n(lly)} m ${n(lrx)} ${n(lry)} l ${n(urx)} ${n(ury)} l ${n(ulx)} ${n(uly)} l h f`,
    ];
  }
  if (type === AnnotationSubtype.Underline) {
    return [`${n(width)} w`, `${n(llx)} ${n(lly + width)} m ${n(lrx)} ${n(lry + width)} l S`];
  }
  if (type === AnnotationSubtype.StrikeOut) {
    return [
      `${n(width)} w`,
      `${n((llx + ulx) / 2)} ${n((lly + uly) / 2)} m ${n((lrx + urx) / 2)} ${n((lry + ury) / 2)} l S`,
    ];
  }
  const amplitude = Math.max(1, height / 10);
  const steps = Math.max(
    2,
    Math.min(2000, Math.round(Math.hypot(lrx - llx, lry - lly) / (amplitude * 2)))
  );
  const path: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = lly + (lry - lly) * t + (i % 2 ? amplitude : 0) + width;
    path.push(`${n(llx + (lrx - llx) * t)} ${n(y)} ${i ? 'l' : 'm'}`);
  }
  return [`${n(width)} w`, path.join(' '), 'S'];
}

/** Highlight, underline, strike-out or squiggly over text, given as rectangles or quads (one per line). */
export function addTextMarkup(
  doc: PdfDocument,
  pageIndex: number,
  type: TextMarkupSubtype,
  options: TextMarkupOptions
): AnnotationInfo {
  const quads = options.quads ?? (options.rects ?? []).map(quadFromRect);
  if (!quads.length) throw new Error(`A ${type} annotation needs at least one rectangle or quad`);
  const xs = quads.flatMap(q => [q[0], q[2], q[4], q[6]]);
  const ys = quads.flatMap(q => [q[1], q[3], q[5], q[7]]);
  const rect = {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
  const color = options.color ?? MARKUP_COLORS[type];
  const dict = baseDict(doc, pageIndex, type, rect, { ...options, color });
  dict.set('QuadPoints', doc.context.obj(quads.flat()));
  const highlight = type === AnnotationSubtype.Highlight;
  const { res, op } = opacityResources(doc, options.opacity, highlight ? 'Multiply' : undefined);
  const comps = colorComponents(color);
  const ops: string[] = op ? [op] : [];
  ops.push(highlight ? fillOpFor(comps)! : strokeOpFor(comps)!);
  for (const q of quads) ops.push(...markupOps(type, q));
  dict.set('AP', doc.context.obj({ N: formXObject(doc.context, bbox(rect), ops.join('\n'), res) }));
  return attach(doc, pageIndex, dict);
}

/** A link area to a web or mail address, or to a page (or named destination) of the document. */
export function addLink(doc: PdfDocument, pageIndex: number, options: LinkOptions): AnnotationInfo {
  if (!options.uri && !options.destination) throw new Error('A link needs a uri or a destination');
  if (options.uri) assertSafeUri(options.uri);
  const context = doc.context;
  const dict = baseDict(
    doc,
    pageIndex,
    AnnotationSubtype.Link,
    options.rect,
    { color: options.color, contents: options.contents },
    false
  );
  dict.set('Border', context.obj([0, 0, options.borderWidth ?? 0]));
  dict.set('H', PdfName.of(options.highlight ?? LinkHighlight.Invert));
  if (options.uri) dict.set('A', context.obj({ S: 'URI', URI: PdfString.of(options.uri) }));
  else if (options.destination) {
    const dest = options.destination;
    dict.set('Dest', 'name' in dest ? PdfString.of(dest.name) : buildDestination(doc, dest));
  }
  return attach(doc, pageIndex, dict);
}

function roundedFrame(w: number, h: number, bw: number): string[] {
  const r = Math.min(w, h) / 5;
  const k = r * 0.5523;
  const [x0, y0, x1, y1] = [bw / 2, bw / 2, w - bw / 2, h - bw / 2];
  return [
    `${n(bw)} w`,
    `${n(x0 + r)} ${n(y0)} m ${n(x1 - r)} ${n(y0)} l`,
    `${n(x1 - r + k)} ${n(y0)} ${n(x1)} ${n(y0 + r - k)} ${n(x1)} ${n(y0 + r)} c`,
    `${n(x1)} ${n(y1 - r)} l ${n(x1)} ${n(y1 - r + k)} ${n(x1 - r + k)} ${n(y1)} ${n(x1 - r)} ${n(y1)} c`,
    `${n(x0 + r)} ${n(y1)} l ${n(x0 + r - k)} ${n(y1)} ${n(x0)} ${n(y1 - r + k)} ${n(x0)} ${n(y1 - r)} c`,
    `${n(x0)} ${n(y0 + r)} l ${n(x0)} ${n(y0 + r - k)} ${n(x0 + r - k)} ${n(y0)} ${n(x0 + r)} ${n(y0)} c S`,
  ];
}

/** A rubber stamp: an image, or a label in a rounded frame (default the icon name). */
export function addStamp(
  doc: PdfDocument,
  pageIndex: number,
  options: StampOptions
): AnnotationInfo {
  const context = doc.context;
  const color = options.color ?? rgb(0.8, 0.1, 0.1);
  const icon = options.icon ?? StampIcon.Draft;
  const box = uprightBox(doc, pageIndex, options.rect, options.flags);
  const dict = baseDict(doc, pageIndex, AnnotationSubtype.Stamp, options.rect, {
    ...options,
    color,
  });
  dict.set('Name', PdfName.of(icon));
  const { res, op } = opacityResources(doc, options.opacity);
  const { width: w, height: h } = box;
  const ops: string[] = op ? [op] : [];
  let finalize: (() => void) | undefined;
  if (options.image) {
    res.set('XObject', context.obj({ Im0: options.image.ref }));
    ops.push('q', `${n(w)} 0 0 ${n(h)} 0 0 cm`, '/Im0 Do', 'Q');
  } else {
    const label = options.label ?? icon.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
    const font = textFont(doc, options.font, label.replace(/\s/g, ''), true);
    finalize = font.finalize?.bind(font);
    res.set('Font', context.obj({ F0: font.resource }));
    const comps = colorComponents(color);
    const bw = Math.max(1, Math.min(w, h) / 15);
    ops.push(strokeOpFor(comps)!, fillOpFor(comps)!, ...roundedFrame(w, h, bw));
    const lineHeight = (font.ascent - font.descent) / 1000;
    let size = (h - 4 * bw) / lineHeight;
    const width = font.widthOfTextAtSize(label, size);
    if (width > w - 4 * bw && width > 0) size *= (w - 4 * bw) / width;
    const x = (w - font.widthOfTextAtSize(label, size)) / 2;
    const y = (h - lineHeight * size) / 2 - (font.descent / 1000) * size;
    ops.push(
      'BT',
      `/F0 ${n(size)} Tf`,
      `1 0 0 1 ${n(x)} ${n(y)} Tm`,
      font.show(label, size, font.isRightToLeft(label)),
      'ET'
    );
  }
  dict.set(
    'AP',
    context.obj({ N: formXObject(context, [0, 0, w, h], ops.join('\n'), res, box.matrix) })
  );
  const info = attach(doc, pageIndex, dict);
  finalize?.();
  return info;
}
