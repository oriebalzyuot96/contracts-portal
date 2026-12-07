import { cssFont, layoutText, paragraphDirections } from './pdf-text-edit';
import { type MeasureText } from './types/text-edit-measure-text.types';
import { type TextStyle } from './models/text-edit-text-style.model';
import { ShapeType } from './enums/shape-type.enum';
import { isLinePreset, presetOutline } from './features/shapes/shape-catalogue';
import type { ShapeStyle } from './models/objects-shape-style.model';
import type { TableData } from './models/objects-table-data.model';
import type { TableCellText } from './models/objects-table-cell-text.model';
import type { ImageAdjust } from './models/objects-image-adjust.model';
import type { PdfRect } from './models/geometry-pdf-rect.model';
export { ShapeType };

/** Words can be typed inside every shape but a line or an arrow. */
export function shapeHoldsText(shape: Pick<ShapeStyle, 'type'> | undefined): boolean {
  return !!shape && shape.type !== ShapeType.Line && shape.type !== ShapeType.Arrow;
}

/**
 * The room for a shape's words, in the same points as `rect`: the box inside the outline and a
 * small margin, narrowed so the words stay inside a circle's or rounded corner's curve.
 */
export function shapeTextRect(
  shape: ShapeStyle,
  rect: { x: number; y: number; width: number; height: number }
): { x: number; y: number; width: number; height: number } {
  const margin = shape.strokeWidth + 4;
  const curve =
    shape.type === ShapeType.Ellipse ? 0.146 : shape.type === ShapeType.Rounded ? 0.18 * 0.29 : 0;
  const dx = margin + rect.width * curve;
  const dy = margin + rect.height * curve;
  return {
    x: rect.x + dx,
    y: rect.y + dy,
    width: Math.max(4, rect.width - dx * 2),
    height: Math.max(4, rect.height - dy * 2),
  };
}
/** Where column `col` sits from the left edge, in a table of `cols` columns. */
export function visualColumn(col: number, cols: number, rtl: boolean | undefined): number {
  return rtl ? cols - 1 - col : col;
}

/** Mirrors the table: the columns swap sides and Tab changes direction, the words stay in their cells. */
export function setTableRtl(table: TableData, rtl: boolean): TableData {
  return { ...table, rtl };
}

/** The cell Tab (or Shift+Tab) goes to; `null` after the last cell (a new row is wanted) or before the first. */
export function nextCell(
  table: TableData,
  row: number,
  col: number,
  backwards: boolean
): { row: number; col: number } | null {
  const cols = table.rows[0]?.length ?? 1;
  const at = row * cols + col + (backwards ? -1 : 1);
  if (at < 0 || at >= table.rows.length * cols) return null;
  return { row: Math.floor(at / cols), col: at % cols };
}

/**
 * Cells of pasted text: tab separated (a spreadsheet), or comma separated over several lines (CSV).
 * Plain text without either is not a grid (`null`) and pastes as ordinary text.
 */
export function parseGrid(text: string): string[][] | null {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const sep = clean.includes('\t')
    ? '\t'
    : clean.includes('\n') && clean.includes(',')
      ? ','
      : '';
  if (!sep) return null;
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) {
      rows[rows.length - 1].push(cell);
      cell = '';
    } else if (ch === '\n') {
      rows[rows.length - 1].push(cell);
      rows.push([]);
      cell = '';
    } else cell += ch;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}

/** Writes `grid` into the table from a cell on; rows are added past the last one, extra columns are dropped. */
export function pasteGrid(
  table: TableData,
  row: number,
  col: number,
  grid: readonly (readonly string[])[]
): TableData {
  const cols = table.rows[0]?.length ?? 1;
  const rows = table.rows.map(r => [...r]);
  grid.forEach((cells, i) => {
    while (rows.length <= row + i) rows.push(Array.from({ length: cols }, () => ''));
    cells.forEach((value, j) => {
      if (col + j < cols) rows[row + i][col + j] = value;
    });
  });
  return { ...table, rows };
}

export function newTable(rows: number, cols: number): TableData {
  return {
    rows: Array.from({ length: Math.max(1, rows) }, () =>
      Array.from({ length: Math.max(1, cols) }, () => '')
    ),
    header: true,
    border: '#5b6475',
    headerFill: '#e8edf3',
  };
}

export function setCell(table: TableData, row: number, col: number, value: string): TableData {
  return {
    ...table,
    rows: table.rows.map((r, i) => (i === row ? r.map((c, j) => (j === col ? value : c)) : r)),
  };
}

/** Inserts a row after `at` (-1 puts it first). */
export function addRow(table: TableData, at: number): TableData {
  const cols = table.rows[0]?.length ?? 1;
  const rows = [...table.rows];
  rows.splice(
    at + 1,
    0,
    Array.from({ length: cols }, () => '')
  );
  return { ...table, rows };
}

export function addColumn(table: TableData, at: number): TableData {
  return { ...table, rows: table.rows.map(r => [...r.slice(0, at + 1), '', ...r.slice(at + 1)]) };
}

/** Removes a row, keeping at least one. */
export function removeRow(table: TableData, at: number): TableData {
  return table.rows.length <= 1 ? table : { ...table, rows: table.rows.filter((_, i) => i !== at) };
}

export function removeColumn(table: TableData, at: number): TableData {
  return (table.rows[0]?.length ?? 0) <= 1
    ? table
    : { ...table, rows: table.rows.map(r => r.filter((_, j) => j !== at)) };
}

/**
 * Row heights of a table drawn `width` points wide: each row tall enough for its tallest cell's
 * wrapped text, never under one line. `pad` is the space inside each cell.
 */
export function tableRowHeights(
  table: TableData,
  width: number,
  style: Pick<TextStyle, 'size' | 'lineHeight'>,
  measure: MeasureText,
  pad = 4
): number[] {
  const cols = table.rows[0]?.length ?? 1;
  const cellWidth = width / cols - pad * 2;
  return table.rows.map(
    row =>
      Math.max(
        ...row.map(cell => layoutText(cell, Math.max(4, cellWidth), style, measure).height)
      ) +
      pad * 2
  );
}
/** The cells that hold words, row by row and left to right, with the place each one is drawn in. */
export function tableCellTexts(
  table: TableData,
  width: number,
  rowHeights: readonly number[],
  pad = 4
): TableCellText[] {
  const cols = table.rows[0]?.length ?? 1;
  const cellWidth = width / cols;
  const cells: TableCellText[] = [];
  let top = 0;
  table.rows.forEach((row, r) => {
    const height = rowHeights[r] ?? 0;
    row.forEach((text, c) => {
      if (text.trim())
        cells.push({
          text,
          rect: {
            x: visualColumn(c, cols, table.rtl) * cellWidth + pad,
            y: top + pad,
            width: Math.max(4, cellWidth - pad * 2),
            height: Math.max(4, height - pad * 2),
          },
        });
    });
    top += height;
  });
  return cells;
}

/** Draws a shape as a PNG `width` × `height` points at `scale` pixels per point. */
export async function drawShape(
  shape: ShapeStyle,
  width: number,
  height: number,
  scale = 3
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const g = canvas.getContext('2d');
  if (!g) throw new Error('canvas unavailable');
  g.scale(scale, scale);
  paintShape(g, shape, width, height);
  return toPng(canvas);
}

/** Paints a shape into `g` filling the box; shared by the drawing and its tests. */
export function paintShape(
  g: CanvasRenderingContext2D,
  shape: ShapeStyle,
  width: number,
  height: number
): void {
  const w = shape.strokeWidth;
  const half = w / 2;
  g.globalAlpha = shape.opacity ?? 1;
  if (shape.flipH || shape.flipV) {
    g.translate(shape.flipH ? width : 0, shape.flipV ? height : 0);
    g.scale(shape.flipH ? -1 : 1, shape.flipV ? -1 : 1);
  }
  g.lineWidth = w;
  g.strokeStyle = shape.stroke;
  g.setLineDash(shape.dashed ? [w * 3, w * 2] : []);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  if (shape.preset) {
    const path = new Path2D(
      presetOutline(shape.preset, Math.max(1, width - w), Math.max(1, height - w), shape.adjust)
    );
    g.translate(half, half);
    if (shape.fill && !isLinePreset(shape.preset)) {
      g.fillStyle = shape.fill;
      g.fill(path);
    }
    if (w > 0) g.stroke(path);
    return;
  }
  switch (shape.type) {
    case 'rect':
      g.rect(half, half, width - w, height - w);
      break;
    case 'rounded':
      g.roundRect(
        half,
        half,
        width - w,
        height - w,
        (Math.min(width, height) * (shape.adjust?.['adj'] ?? 18000)) / 100000
      );
      break;
    case 'ellipse':
      g.ellipse(
        width / 2,
        height / 2,
        Math.max(0.5, width / 2 - half),
        Math.max(0.5, height / 2 - half),
        0,
        0,
        Math.PI * 2
      );
      break;
    case 'line':
    case 'arrow': {
      const y = height / 2;
      const head = shape.type === 'arrow' ? Math.min(height / 2, Math.max(6, w * 4)) : 0;
      g.moveTo(half, y);
      g.lineTo(width - half - (head ? head * 0.6 : 0), y);
      g.stroke();
      if (head) {
        g.setLineDash([]);
        g.fillStyle = shape.stroke;
        g.beginPath();
        g.moveTo(width - half, y);
        g.lineTo(width - half - head, y - head / 2);
        g.lineTo(width - half - head, y + head / 2);
        g.closePath();
        g.fill();
      }
      return;
    }
  }
  if (shape.fill) {
    g.fillStyle = shape.fill;
    g.fill();
  }
  if (w > 0) g.stroke();
}
export function hasAdjust(adjust: ImageAdjust | undefined): boolean {
  const crop = adjust?.crop;
  return (
    !!adjust &&
    (!!adjust.rotate ||
      !!adjust.flipH ||
      !!adjust.flipV ||
      !!(crop && (crop.top || crop.right || crop.bottom || crop.left)))
  );
}

/** The part of the picture kept by a crop, in its own pixels. */
export function cropSource(
  natural: { width: number; height: number },
  crop: ImageAdjust['crop']
): { sx: number; sy: number; sw: number; sh: number } {
  const c = { top: 0, right: 0, bottom: 0, left: 0, ...crop };
  const clamp = (v: number) => Math.max(0, Math.min(0.45, v));
  const sx = natural.width * clamp(c.left);
  const sy = natural.height * clamp(c.top);
  return {
    sx,
    sy,
    sw: Math.max(1, natural.width - sx - natural.width * clamp(c.right)),
    sh: Math.max(1, natural.height - sy - natural.height * clamp(c.bottom)),
  };
}

/** The crop's removed share on each side of the turned and mirrored picture, as the reader sees it. */
function visibleCrop(adjust: ImageAdjust | undefined): NonNullable<ImageAdjust['crop']> {
  const c = { top: 0, right: 0, bottom: 0, left: 0, ...adjust?.crop };
  const clamp = (v: number) => Math.max(0, Math.min(0.45, v));
  let { top, right, bottom, left } = {
    top: clamp(c.top),
    right: clamp(c.right),
    bottom: clamp(c.bottom),
    left: clamp(c.left),
  };
  if (adjust?.flipH) [left, right] = [right, left];
  if (adjust?.flipV) [top, bottom] = [bottom, top];
  switch (adjust?.rotate) {
    case 90:
      return { top: left, right: top, bottom: right, left: bottom };
    case 180:
      return { top: bottom, right: left, bottom: top, left: right };
    case 270:
      return { top: right, right: bottom, bottom: left, left: top };
    default:
      return { top, right, bottom, left };
  }
}

/** The frame of a picture after its crop changes: it shrinks to the kept part, which stays where it was. */
export function cropFrame(rect: PdfRect, before: ImageAdjust | undefined, after: ImageAdjust): PdfRect {
  const was = visibleCrop(before);
  const now = visibleCrop(after);
  const fullWidth = rect.width / (1 - was.left - was.right);
  const fullHeight = rect.height / (1 - was.top - was.bottom);
  return {
    x: rect.x + (now.left - was.left) * fullWidth,
    y: rect.y + (now.top - was.top) * fullHeight,
    width: fullWidth * (1 - now.left - now.right),
    height: fullHeight * (1 - now.top - now.bottom),
  };
}

export async function drawImage(
  src: string,
  width: number,
  height: number,
  opacity = 1,
  scale = 3,
  adjust?: ImageAdjust
): Promise<Uint8Array> {
  const image = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const g = canvas.getContext('2d');
  if (!g) throw new Error('canvas unavailable');
  g.globalAlpha = Math.max(0, Math.min(1, opacity));
  const { sx, sy, sw, sh } = cropSource(
    { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height },
    adjust?.crop
  );
  const turned = adjust?.rotate === 90 || adjust?.rotate === 270;
  g.translate(canvas.width / 2, canvas.height / 2);
  g.rotate(((adjust?.rotate ?? 0) * Math.PI) / 180);
  g.scale(adjust?.flipH ? -1 : 1, adjust?.flipV ? -1 : 1);
  const [w, h] = turned ? [canvas.height, canvas.width] : [canvas.width, canvas.height];
  g.drawImage(image, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
  return toPng(canvas);
}

/** Draws a table as a PNG: borders, a shaded header row, and each cell's text wrapped in it. */
export async function drawTable(
  table: TableData,
  width: number,
  style: TextStyle,
  appFamily: string,
  scale = 3
): Promise<{ png: Uint8Array; height: number; cells: TableCellText[] }> {
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('canvas unavailable');
  probe.font = cssFont(style, style.size, appFamily);
  const measure: MeasureText = text => probe.measureText(text).width;
  const pad = 4;
  const heights = tableRowHeights(table, width, style, measure, pad);
  const height = heights.reduce((sum, h) => sum + h, 0);
  const cols = table.rows[0]?.length ?? 1;
  const cellWidth = width / cols;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const g = canvas.getContext('2d');
  if (!g) throw new Error('canvas unavailable');
  g.scale(scale, scale);
  g.textBaseline = 'alphabetic';
  let y = 0;
  table.rows.forEach((row, r) => {
    const h = heights[r];
    const header = table.header && r === 0;
    if (header) {
      g.fillStyle = table.headerFill;
      g.fillRect(0, y, width, h);
    }
    row.forEach((cell, c) => {
      const bold = header ? { ...style, bold: true } : style;
      g.font = cssFont(bold, style.size, appFamily);
      g.fillStyle = style.color;
      const lines = layoutText(cell, cellWidth - pad * 2, style, measure).lines;
      const dirs = paragraphDirections(cell, style.dir);
      let paragraph = 0;
      lines.forEach((line, i) => {
        const dir = dirs[paragraph] ?? 'ltr';
        if (line.last) paragraph += 1;
        const baseline = y + pad + i * style.size * style.lineHeight + style.size * 0.85;
        g.direction = dir;
        const center = style.align === 'center';
        const right = !center && (dir === 'rtl') === (style.align !== 'end');
        g.textAlign = center ? 'center' : right ? 'right' : 'left';
        const x =
          visualColumn(c, cols, table.rtl) * cellWidth +
          (center ? cellWidth / 2 : right ? cellWidth - pad : pad);
        g.fillText(line.text, x, baseline, cellWidth - pad * 2);
      });
    });
    y += h;
  });
  // Grid lines last, so cell shading never covers them.
  g.strokeStyle = table.border;
  g.lineWidth = 0.8;
  g.strokeRect(0.4, 0.4, width - 0.8, height - 0.8);
  let lineY = 0;
  heights.slice(0, -1).forEach(h => {
    lineY += h;
    g.beginPath();
    g.moveTo(0, lineY);
    g.lineTo(width, lineY);
    g.stroke();
  });
  for (let c = 1; c < cols; c++) {
    g.beginPath();
    g.moveTo(c * cellWidth, 0);
    g.lineTo(c * cellWidth, height);
    g.stroke();
  }
  return { png: await toPng(canvas), height, cells: tableCellTexts(table, width, heights, pad) };
}

/** Reads a picture file as a data URL, refusing anything but PNG, JPEG, GIF and WebP. */
export function readImageFile(file: File): Promise<string> {
  if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type))
    return Promise.reject(new Error('not an image'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** The size an image of `natural` size gets when placed, at most `max` points on its longer side. */
export function fitImage(
  natural: { width: number; height: number },
  max = 220
): { width: number; height: number } {
  const ratio = natural.width / Math.max(1, natural.height);
  return ratio >= 1 ? { width: max, height: max / ratio } : { width: max * ratio, height: max };
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('could not read the image'));
    image.src = src;
  });
}

async function toPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('could not draw');
  return new Uint8Array(await blob.arrayBuffer());
}
