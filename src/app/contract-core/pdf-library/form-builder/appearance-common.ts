/** What every widget appearance shares: the frame, the clip box and the form XObject itself. */
import type { PdfContext } from '../context';
import { fillColorOp, strokeColorOp } from '../graphics';
import { formatNumber, type PdfDict, type PdfRef } from '../objects';
import type { WidgetStyle } from '../types/form-builder-appearance.types';
import type { FormFont } from '../types/form-builder-fonts.types';
import { appearanceMatrix } from './geometry';
import type { WidgetBox } from '../types/form-builder-geometry.types';

export const f = formatNumber;
/** Width the border takes on each side (0 without a border). */
export function borderInset(style: WidgetStyle): number {
  return style.borderColor && style.borderWidth > 0 ? style.borderWidth : 0;
}

/** Background fill and border stroke of a rectangular widget. */
export function frameOps(box: WidgetBox, style: WidgetStyle): string[] {
  const { width: w, height: h } = box;
  const ops: string[] = [];
  if (style.backgroundColor)
    ops.push(fillColorOp(style.backgroundColor), `0 0 ${f(w)} ${f(h)} re`, 'f');
  const bw = borderInset(style);
  if (bw > 0 && style.borderColor)
    ops.push(
      strokeColorOp(style.borderColor),
      `${f(bw)} w`,
      `${f(bw / 2)} ${f(bw / 2)} ${f(w - bw)} ${f(h - bw)} re`,
      'S'
    );
  return ops;
}

/** The clip path that keeps content inside the border. */
export function clipOps(box: WidgetBox, style: WidgetStyle): string[] {
  const inset = borderInset(style);
  return [
    `${f(inset)} ${f(inset)} ${f(Math.max(0, box.width - 2 * inset))} ${f(Math.max(0, box.height - 2 * inset))} re`,
    'W',
    'n',
  ];
}

/** Line height of a font at a size. */
export function lineHeight(font: FormFont, size: number): number {
  return ((font.ascent - font.descent) / 1000) * size;
}

/** Resources naming one font under its /DR key. */
export function fontResources(context: PdfContext, font: FormFont): PdfDict {
  return context.obj({ Font: { [font.resourceName]: font.ref } });
}

/**
 * Registers an appearance stream: a form XObject whose /BBox is the upright box and whose
 * /Matrix undoes the page rotation.
 */
export function appearanceStream(
  context: PdfContext,
  box: WidgetBox,
  ops: readonly string[],
  resources?: PdfDict
): PdfRef {
  const matrix = appearanceMatrix(box);
  return context.register(
    context.flateStream(ops.length ? ops.join('\n') + '\n' : '', {
      Type: 'XObject',
      Subtype: 'Form',
      FormType: 1,
      BBox: [0, 0, box.width, box.height],
      Matrix: matrix ? [...matrix] : undefined,
      Resources: resources ?? context.obj({}),
    })
  );
}
