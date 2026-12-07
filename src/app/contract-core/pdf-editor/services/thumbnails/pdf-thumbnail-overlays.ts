import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { buildPdfFieldView, type PdfFieldView } from '../../models/pdf-field-view.model';
import { drawImage, drawShape, drawTable } from '../../pdf-objects';
import { drawInk, drawNote } from '../../pdf-annotations';
import { drawTextBox } from '../../pdf-text-edit';
import { type TextBox } from '../../models/text-edit-text-box.model';
import type { ThumbDraw, ThumbImageLoader, ThumbOverlay } from '../../types/pdf-thumbnails.types';

/** Pixels per point of the pictures made for an edit: a thumbnail is a fifth of the page at most. */
const PICTURE_SCALE = 0.75;

/** Strings longer than this (a picture) count by their length and end, so a key stays small. */
const shortened = (_key: string, value: unknown): unknown =>
  typeof value === 'string' && value.length > 80 ? `${value.length}:${value.slice(-24)}` : value;

/** What a thumbnail needs to know to tell whether a field or an edit changed. */
export const overlayKey = (value: unknown): string => JSON.stringify(value, shortened);

/** Fields and edits are replaced, never changed in place, so a key is worked out once per object. */
const fieldKeys = new WeakMap<FieldInterfaceNew, Map<string, string>>();
const editKeys = new WeakMap<TextBox, string>();

function fieldKeyOf(field: FieldInterfaceNew, lang: string): string {
  let byLanguage = fieldKeys.get(field);
  if (!byLanguage) fieldKeys.set(field, (byLanguage = new Map()));
  let key = byLanguage.get(lang);
  if (key === undefined) byLanguage.set(lang, (key = overlayKey([lang, field])));
  return key;
}

function editKeyOf(box: TextBox): string {
  let key = editKeys.get(box);
  if (key === undefined) editKeys.set(box, (key = overlayKey(box)));
  return key;
}

/** Prepared drawings are kept per field or edit, so a thumbnail painted again does no work twice. */
const preparedFields = new WeakMap<FieldInterfaceNew, Map<string, Promise<ThumbDraw | null>>>();
const preparedEdits = new WeakMap<TextBox, Promise<ThumbDraw | null>>();

const imageSource = (src: string, isSvg: boolean): string =>
  isSvg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}` : src;

/** Draws one field as the screen shows it: its boxes, ticks, arrows, texts and pictures. */
export function paintFieldView(
  context: CanvasRenderingContext2D,
  view: PdfFieldView,
  scale: number,
  pictures: ReadonlyMap<number, HTMLImageElement>
): void {
  const drawPictures = (): void => {
    view.images.forEach((image, index) => {
      const picture = pictures.get(index);
      if (!picture) return;
      context.save();
      if (image.clipCircle) {
        context.beginPath();
        context.arc(
          image.clipCircle.cx * scale,
          image.clipCircle.cy * scale,
          image.clipCircle.r * scale,
          0,
          2 * Math.PI
        );
        context.clip();
      }
      context.drawImage(
        picture,
        image.x * scale,
        image.y * scale,
        image.width * scale,
        image.height * scale
      );
      context.restore();
    });
  };

  if (!view.imagesAboveBoxes) drawPictures();

  for (const box of view.boxes) {
    context.beginPath();
    if (box.round) {
      context.arc(
        (box.x + box.width / 2) * scale,
        (box.y + box.height / 2) * scale,
        (box.width / 2) * scale,
        0,
        2 * Math.PI
      );
    } else if (box.radius > 0 && typeof context.roundRect === 'function') {
      context.roundRect(
        box.x * scale,
        box.y * scale,
        box.width * scale,
        box.height * scale,
        box.radius * scale
      );
    } else {
      context.rect(box.x * scale, box.y * scale, box.width * scale, box.height * scale);
    }
    if (box.fill && box.fill !== 'transparent') {
      context.fillStyle = box.fill;
      context.fill();
    }
    if (box.stroke) {
      context.strokeStyle = box.stroke;
      context.lineWidth = Math.max(1, scale);
      context.setLineDash(box.dashed ? [6 * scale, 3 * scale] : []);
      context.stroke();
    }
  }
  context.setLineDash([]);

  context.lineWidth = Math.max(1, scale * 1.5);
  context.strokeStyle = '#1a1a1a';
  for (const tick of view.ticks) {
    context.beginPath();
    tick.points.forEach(([x, y], index) =>
      index ? context.lineTo(x * scale, y * scale) : context.moveTo(x * scale, y * scale)
    );
    context.stroke();
  }

  context.fillStyle = '#5b6475';
  for (const triangle of view.triangles) {
    context.beginPath();
    context.moveTo(triangle.x * scale, triangle.y * scale);
    context.lineTo((triangle.x + triangle.width) * scale, triangle.y * scale);
    context.lineTo((triangle.x + triangle.width / 2) * scale, (triangle.y + triangle.height) * scale);
    context.closePath();
    context.fill();
  }

  context.textBaseline = 'top';
  for (const text of view.texts) {
    const size = text.fontSize * scale;
    if (size < 1) continue;
    context.font = `${text.italic ? 'italic ' : ''}${text.bold ? 'bold ' : ''}${size}px ${text.fontFamily}`;
    context.fillStyle = text.color;
    context.direction = text.rtl ? 'rtl' : 'ltr';
    context.textAlign = text.align === 'right' ? 'right' : 'left';
    const x = (text.align === 'right' ? text.x + (text.width ?? 0) : text.x) * scale;
    text.text.split('\n').forEach((line, index) => {
      context.fillText(line, x, (text.y + index * text.fontSize * 1.2) * scale);
    });
  }

  if (view.imagesAboveBoxes) drawPictures();
}

async function prepareField(
  field: FieldInterfaceNew,
  lang: string,
  load: ThumbImageLoader
): Promise<ThumbDraw | null> {
  let view = buildPdfFieldView(field, lang);
  const loaded = await Promise.all(
    view.images.map(image => load(imageSource(image.src, image.isSvg)))
  );
  const first = loaded[0];
  if (first?.naturalWidth) {
    view = buildPdfFieldView(field, lang, undefined, {
      width: first.naturalWidth,
      height: first.naturalHeight,
    });
  }
  const pictures = new Map<number, HTMLImageElement>();
  loaded.forEach((picture, index) => {
    if (picture) pictures.set(index, picture);
  });
  const drawn = view;
  return (context, scale) => paintFieldView(context, drawn, scale, pictures);
}

/** A field drawn the way the screen draws it, so a thumbnail shows what the person added or filled. */
export function fieldOverlay(field: FieldInterfaceNew, lang: string): ThumbOverlay {
  return {
    key: fieldKeyOf(field, lang),
    prepare(load: ThumbImageLoader): Promise<ThumbDraw | null> {
      let byLanguage = preparedFields.get(field);
      if (!byLanguage) preparedFields.set(field, (byLanguage = new Map()));
      let draw = byLanguage.get(lang);
      if (!draw) byLanguage.set(lang, (draw = prepareField(field, lang, load)));
      return draw;
    },
  };
}

/** The picture an edit that is not yet saved into the file draws, as a PNG; null when it draws nothing. */
async function pictureOf(
  box: TextBox,
  appFont: string
): Promise<{ png: Uint8Array; height: number } | null> {
  const { width, height } = box.rect;
  switch (box.kind) {
    case 'image':
      return box.image
        ? {
            png: await drawImage(box.image.src, width, height, box.image.opacity, PICTURE_SCALE, box.image),
            height,
          }
        : null;
    case 'ink':
      return box.ink ? { png: await drawInk(box.ink, width, height), height } : null;
    case 'note':
      return box.note ? { png: await drawNote(box.note, width, height, appFont), height } : null;
    case 'shape':
      return box.shape ? { png: await drawShape(box.shape, width, height, PICTURE_SCALE), height } : null;
    case 'table':
      return box.table ? drawTable(box.table, width, box.style, appFont, PICTURE_SCALE) : null;
    case 'redact':
    case 'link':
    case 'chart':
      return null;
    default:
      return box.text.trim() ? drawTextBox(box, appFont, PICTURE_SCALE) : null;
  }
}

async function prepareEdit(
  box: TextBox,
  appFont: string,
  load: ThumbImageLoader
): Promise<ThumbDraw | null> {
  let picture: HTMLImageElement | null = null;
  let height = box.rect.height;
  if (box.kind !== 'redact' && box.kind !== 'link') {
    const drawn = await pictureOf(box, appFont).catch(() => null);
    if (drawn) {
      const url = URL.createObjectURL(new Blob([drawn.png as BlobPart], { type: 'image/png' }));
      picture = await load(url);
      URL.revokeObjectURL(url);
      height = drawn.height;
    }
  }
  if (!picture && !box.cover && box.kind !== 'redact') return null;
  return (context, scale) => {
    if (box.cover) {
      context.fillStyle = box.cover.color;
      context.fillRect(
        box.cover.x * scale,
        box.cover.y * scale,
        box.cover.width * scale,
        box.cover.height * scale
      );
    }
    if (box.kind === 'redact') {
      context.fillStyle = '#000';
      context.fillRect(
        box.rect.x * scale,
        box.rect.y * scale,
        box.rect.width * scale,
        box.rect.height * scale
      );
    }
    if (picture) {
      context.drawImage(
        picture,
        box.rect.x * scale,
        box.rect.y * scale,
        box.rect.width * scale,
        height * scale
      );
    }
  };
}

/** An edit that is not yet saved into the file: what it covers, and what it puts on the page. */
export function editOverlay(box: TextBox, appFont: () => string): ThumbOverlay {
  return {
    key: editKeyOf(box),
    prepare(load: ThumbImageLoader): Promise<ThumbDraw | null> {
      let draw = preparedEdits.get(box);
      if (!draw) preparedEdits.set(box, (draw = prepareEdit(box, appFont(), load)));
      return draw;
    },
  };
}
