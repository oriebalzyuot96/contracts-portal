import { formatNumber, PdfDocument, SaveMode } from '@contract-core/pdf-library';
import type { PdfImage, PdfPage } from '@contract-core/pdf-library';
import { fromViewSpace } from '@contract-core/pdf-library/content';
import { TextAlign } from '../../enums/text-align.enum';
import { OverlayTextMode } from '../../enums/text-replace-overlay-text-mode.enum';
import { TextFontFile } from '../../enums/text-replace-text-font-file.enum';
import { OverlayFonts, writeOverlayText } from '../../features/text-replace/overlay-text-writer';
import { rectOf } from '../../pdf-geometry';
import { type PdfRect } from '../../models/geometry-pdf-rect.model';
import { isRotatable, rotatedImageBasis, rotationOf } from '../../pdf-field-rotation';
import { type FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import type { LoadedFont } from '../../models/download-loaded-font.model';
import type { FieldsWriteResult } from '../../models/download-fields-write-result.model';
import type { FieldsWriteOptions } from '../../models/download-fields-write-options.model';
import { fieldPictureOf } from './field-picture.util';

const DEFAULT_FONT_SIZE = 20;
const LINE_HEIGHT = 1.2;
const RADIO_ROW = 30;
const RADIO_RADIUS = 10;
const RADIO_DOT_RADIUS = 8;
const RADIO_LABEL_OFFSET = 30;
const CHECK_SIDE = 20;
const CIRCLE_CURVE = 0.5523;
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const IMAGE_FIELDS: ReadonlySet<FieldType> = new Set([
  FieldType.Signature,
  FieldType.Stamp,
  FieldType.Image,
  FieldType.Initials,
  FieldType.QrCode,
  FieldType.Barcode,
]);
const BLACK = { r: 0, g: 0, b: 0 };

const tickedBox = (field: FieldInterfaceNew): boolean => field['checked'] === true;

function textOf(field: FieldInterfaceNew): string {
  const own = field.value;
  if (typeof own === 'string' && own.trim()) return own;
  if (typeof own === 'number') return String(own);
  return typeof field.defaultValue === 'string' ? field.defaultValue : '';
}

const numbers = (...values: number[]): string => values.map(formatNumber).join(' ');

/** A shown-page point as PDF user space, so the page's rotation and crop box are undone. */
const toUser = (page: PdfPage, x: number, y: number): { x: number; y: number } =>
  fromViewSpace(page, { x, y });

function drawImage(page: PdfPage, image: PdfImage, rect: PdfRect, rotation = 0): void {
  const scale = Math.min(rect.width / image.width, rect.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  const basis = rotatedImageBasis(
    { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
    width,
    height,
    rotation
  );
  const { origin: corner, across: right, up: top } = basis;
  const origin = toUser(page, corner.x, corner.y);
  const across = toUser(page, corner.x + right.x, corner.y + right.y);
  const up = toUser(page, corner.x + top.x, corner.y + top.y);
  page.pushOperators(
    'q',
    `${numbers(
      width * (across.x - origin.x),
      width * (across.y - origin.y),
      height * (up.x - origin.x),
      height * (up.y - origin.y),
      origin.x,
      origin.y
    )} cm`,
    `${page.addResource('XObject', 'Im', image.ref).asString()} Do`,
    'Q'
  );
}

function strokePath(page: PdfPage, width: number, path: string[]): void {
  page.pushOperators('q', '0 0 0 RG', `${formatNumber(width)} w`, '1 J', '1 j', ...path, 'S', 'Q');
}

function drawTick(page: PdfPage, x: number, y: number, side: number): void {
  const points = [
    [x + side * 0.2, y + side * 0.5],
    [x + side * 0.4, y + side * 0.7],
    [x + side * 0.8, y + side * 0.3],
  ].map(([px, py]) => toUser(page, px, py));
  strokePath(page, Math.max(1, side * 0.1), [
    `${numbers(points[0].x, points[0].y)} m`,
    `${numbers(points[1].x, points[1].y)} l`,
    `${numbers(points[2].x, points[2].y)} l`,
  ]);
}

function circlePath(page: PdfPage, cx: number, cy: number, radius: number): string[] {
  const k = radius * CIRCLE_CURVE;
  const p = (x: number, y: number): string => numbers(...Object.values(toUser(page, x, y)));
  return [
    `${p(cx + radius, cy)} m`,
    `${p(cx + radius, cy + k)} ${p(cx + k, cy + radius)} ${p(cx, cy + radius)} c`,
    `${p(cx - k, cy + radius)} ${p(cx - radius, cy + k)} ${p(cx - radius, cy)} c`,
    `${p(cx - radius, cy - k)} ${p(cx - k, cy - radius)} ${p(cx, cy - radius)} c`,
    `${p(cx + k, cy - radius)} ${p(cx + radius, cy - k)} ${p(cx + radius, cy)} c`,
    'h',
  ];
}

function drawRadioMark(page: PdfPage, cx: number, cy: number, selected: boolean): void {
  strokePath(page, 1, circlePath(page, cx, cy, RADIO_RADIUS));
  if (selected) {
    page.pushOperators('q', '0 0 0 rg', ...circlePath(page, cx, cy, RADIO_DOT_RADIUS), 'f', 'Q');
  }
}

/**
 * Writes the fields' values into the PDF as page content: text shaped and embedded with the
 * TrueType fonts the app ships (so Arabic joins and reads right to left), ticks for ticked boxes
 * and radio options, pictures for signatures and stamp-like values (a picture that is not PNG or
 * JPEG, such as an SVG signature, goes through `options.rasterize` first). Field rects are in shown-page points from
 * the top-left, so each page's rotation and crop box are undone when writing. Returns null when
 * the file is signed and the person declined to rewrite it.
 */
export async function writeFieldValues(
  bytes: Uint8Array,
  fields: readonly FieldInterfaceNew[],
  options: FieldsWriteOptions
): Promise<FieldsWriteResult | null> {
  const doc = await PdfDocument.load(bytes);
  const signed = doc.isSigned();
  if (signed && !(await options.confirmRewrite?.())) return null;

  const fonts = new OverlayFonts(doc);
  const fontFiles = new Map<TextFontFile, Promise<LoadedFont>>();
  const fontFor = (file: TextFontFile): Promise<LoadedFont> => {
    let pending = fontFiles.get(file);
    if (!pending) {
      pending = options.loadFont(file).then(data => ({ data, font: fonts.get(data) }));
      fontFiles.set(file, pending);
    }
    return pending;
  };
  const skipped: string[] = [];

  const writeText = async (
    page: PdfPage,
    text: string,
    rect: PdfRect,
    size: number,
    bold: boolean,
    rtl: boolean,
    centerVertically: boolean
  ): Promise<boolean> => {
    const { data, font } = await fontFor(bold ? TextFontFile.SansBold : TextFontFile.Sans);
    if (!font) return false;
    const lineBox = size * LINE_HEIGHT;
    const shift = centerVertically ? Math.max(0, (rect.height - lineBox) / 2) : 0;
    return writeOverlayText(page, font, {
      mode: OverlayTextMode.Visible,
      font: data,
      text,
      rect: { ...rect, y: rect.y + shift, height: rect.height - shift },
      size,
      lineHeight: LINE_HEIGHT,
      color: BLACK,
      rtl,
      align: TextAlign.Start,
      indent: 0,
      wrap: true,
    });
  };

  const images = new Map<string, PdfImage | null>();
  const embedPicture = async (value: string): Promise<PdfImage | null> => {
    if (images.has(value)) return images.get(value) ?? null;
    const picture = fieldPictureOf(value);
    let image: PdfImage | null = null;
    try {
      if (picture?.kind === 'png') image = await doc.embedPng(picture.bytes);
      else if (picture?.kind === 'jpeg') image = await doc.embedJpg(picture.bytes);
      else if (picture) {
        const png = await options.rasterize?.(picture.bytes);
        image = png ? await doc.embedPng(png) : null;
      }
    } catch {
      image = null;
    }
    images.set(value, image);
    return image;
  };

  for (const field of fields) {
    const page = Number.isInteger(field.page) ? field.page : -1;
    if (page < 0 || page >= doc.getPageCount()) {
      skipped.push(field.id);
      continue;
    }
    const target = doc.getPage(page);
    const rect = rectOf(field);
    const size = Number(field.formatting?.fontSize) || DEFAULT_FONT_SIZE;
    const bold = !!field.formatting?.bold;
    const value = textOf(field);
    const rtl = ARABIC.test(value) || !!field.isRTL;
    let written = true;

    if (field.type === FieldType.Checkbox) {
      if (tickedBox(field)) drawTick(target, rect.x, rect.y, rect.width || CHECK_SIDE);
    } else if (field.type === FieldType.RadioGroup) {
      const options = Array.isArray(field['options']) ? (field['options'] as string[]) : [];
      for (const [index, option] of options.entries()) {
        const top = rect.y + index * RADIO_ROW;
        drawRadioMark(target, rect.x + RADIO_RADIUS, top + RADIO_RADIUS, option === value);
        const label = {
          x: rect.x + RADIO_LABEL_OFFSET,
          y: top + 3,
          width: rect.width,
          height: size,
        };
        written =
          (await writeText(target, option, label, size, bold, ARABIC.test(option), false)) &&
          written;
      }
    } else if (IMAGE_FIELDS.has(field.type)) {
      const image = value.trim() ? await embedPicture(value) : null;
      if (image) drawImage(target, image, rect, isRotatable(field.type) ? rotationOf(field) : 0);
      written = !!image || !value.trim();
    } else if (/^data:/i.test(value) || !value.trim()) {
      written = !value.trim();
    } else {
      written = await writeText(target, value, rect, size, bold, rtl, true);
    }
    if (!written) skipped.push(field.id);
  }

  fonts.finalize();
  const saved = await doc.save({ mode: SaveMode.Auto, allowBreakingSignatures: signed });
  return { bytes: saved, skipped };
}
