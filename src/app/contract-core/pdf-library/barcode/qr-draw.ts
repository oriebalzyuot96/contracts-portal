/** Draws a QR symbol on a page as one vector path. */
import { fillColorOp, grayscale } from '../graphics';
import { formatNumber } from '../objects';
import type { PdfPage } from '../page';
import type { Rect } from '../types/page.types';
import { QrOptionsError } from './errors';
import { QR_LIMITS } from '../constants/barcode.constants';
import { encodeQr } from './qr-encode';
import type { DrawQrCodeOptions, QrMatrix, QrPlacement, QrRun } from '../types/barcode-qr.types';

const DECIMALS = 4;
const SCALE = 10 ** DECIMALS;

/** Each row's dark modules as left-to-right runs, so a row of n touching modules is one rectangle. */
export function qrRuns(matrix: QrMatrix): QrRun[] {
  const { size, modules } = matrix;
  const runs: QrRun[] = [];
  for (let row = 0; row < size; row++) {
    let start = -1;
    for (let col = 0; col <= size; col++) {
      const dark = col < size && modules[row * size + col] === 1;
      if (dark && start < 0) start = col;
      else if (!dark && start >= 0) {
        runs.push({ row, col: start, length: col - start });
        start = -1;
      }
    }
  }
  return runs;
}

/**
 * Fits a symbol and its quiet zone into a rectangle: square, centred, sized by the smaller side.
 * The module side is rounded down to four decimals, so the symbol never spills out of the rectangle.
 */
export function placeQr(size: number, rect: Rect, quietZone?: number): QrPlacement {
  const quiet = quietZone ?? QR_LIMITS.defaultQuietZone;
  if (!Number.isInteger(quiet) || quiet < 0 || quiet > QR_LIMITS.maxQuietZone)
    throw new QrOptionsError(
      `The QR quiet zone must be a whole number of modules from 0 to ${QR_LIMITS.maxQuietZone}`
    );
  const { x, y, width, height } = rect;
  if (![x, y, width, height].every(value => Number.isFinite(value)))
    throw new QrOptionsError('The QR rectangle needs finite x, y, width and height');
  if (width <= 0 || height <= 0)
    throw new QrOptionsError('The QR rectangle needs a width and height above zero');
  const span = size + 2 * quiet;
  const module = Math.floor((Math.min(width, height) / span) * SCALE) / SCALE;
  if (module <= 0) throw new QrOptionsError('The QR rectangle is too small to draw in');
  const side = module * span;
  return {
    x: x + (width - side) / 2,
    top: y + (height + side) / 2,
    module,
    quietZone: quiet,
    span,
  };
}

const fixed = (value: number): string => formatNumber(Math.round(value * SCALE) / SCALE);

/**
 * The content operators of a symbol. A matrix maps module units onto the page (origin at the top
 * left of the quiet zone, y downwards), so every rectangle has whole-number coordinates, rows
 * share exact edges, and all dark modules are one path painted with one fill.
 */
export function qrOperators(
  matrix: QrMatrix,
  placement: QrPlacement,
  colors: Pick<DrawQrCodeOptions, 'darkColor' | 'lightColor'> = {}
): string[] {
  const { module, quietZone, span } = placement;
  const scale = fixed(module);
  const ops = ['q', `${scale} 0 0 -${scale} ${fixed(placement.x)} ${fixed(placement.top)} cm`];
  if (colors.lightColor) ops.push(fillColorOp(colors.lightColor), `0 0 ${span} ${span} re`, 'f');
  const runs = qrRuns(matrix);
  if (runs.length) {
    ops.push(fillColorOp(colors.darkColor ?? grayscale(0)));
    for (const run of runs)
      ops.push(`${run.col + quietZone} ${run.row + quietZone} ${run.length} 1 re`);
    ops.push('f');
  }
  ops.push('Q');
  return ops;
}

/**
 * Draws the text as a QR code inside `options.rect` and returns the symbol drawn. Throws
 * {@link QrCapacityError} when the text does not fit and {@link QrOptionsError} for a rectangle,
 * quiet zone, version or mask that cannot be used; nothing is drawn in either case.
 */
export function drawQrCode(page: PdfPage, text: string, options: DrawQrCodeOptions): QrMatrix {
  if (!options?.rect) throw new QrOptionsError('The QR rectangle is required');
  placeQr(QR_LIMITS.minVersion * 4 + 17, options.rect, options.quietZone);
  const matrix = encodeQr(text, options);
  const placement = placeQr(matrix.size, options.rect, options.quietZone);
  page.pushOperators(...qrOperators(matrix, placement, options));
  return matrix;
}
