import { CHART_MARGIN_LINES, CHART_PART_SIDE, INSIDE_SHARE, MIN_CHART_SIDE, MIN_IMAGE_SIDE } from '../constants/ocr-layout.constants';
import { OcrDirection } from '../enums/ocr-direction.enum';
import { OcrRegionKind } from '../enums/ocr-region-kind.enum';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrCellReader } from '../models/ocr-cell-reader.model';
import type { OcrColourClass } from '../models/ocr-colour-class.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import type { OcrLayout } from '../models/ocr-layout.model';
import type { OcrLayoutDetectors } from '../models/ocr-layout-detectors.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrPageResult } from '../models/ocr-page-result.model';
import type { OcrRegion } from '../models/ocr-region.model';
import type { OcrTable } from '../models/ocr-table.model';
import { joinAlignedBoxes } from '../utils/ocr-aligned-boxes.util';
import { grow, insideShare, union } from '../utils/ocr-box.util';
import { rereadWeakCells } from '../utils/ocr-cell-reread.util';
import { cellTexts } from '../utils/ocr-cell-text.util';
import { colourClasses } from '../utils/ocr-colour-classes.util';
import { darkBarMarks, darkBarSide } from '../utils/ocr-dark-bars.util';
import { foregroundMask } from '../utils/ocr-foreground-mask.util';
import { inkMask } from '../utils/ocr-ink-mask.util';
import { maskComponents } from '../utils/ocr-mask-components.util';
import { scatterDots } from '../utils/ocr-scatter-dots.util';
import { looksLikeStamp } from '../utils/ocr-stamp.util';
import { readingOrder } from '../utils/ocr-text-regions.util';

/**
 * Splits a recognised page into regions: tables (with their cell text), charts, shapes (with the
 * text inside them), pictures (logos, stamps, signatures: kept as images, never read as text) and
 * plain text. Detection strategies are injected, so each kind can be improved or replaced alone.
 * Every step is a pass over the pixels or the lines; nothing is quadratic in the page size.
 */
export class OcrLayoutAnalyzer {
  constructor(
    private readonly detectors: OcrLayoutDetectors,
    private readonly cellReader?: OcrCellReader
  ) {}

  analyze(image: OcrImage, page: OcrPageResult): OcrLayout {
    let lines = page.lines.slice();
    const regions: OcrRegion[] = [];
    const taken = (lineList: readonly OcrLine[]) => {
      const set = new Set(lineList);
      lines = lines.filter(line => !set.has(line));
    };

    const found: OcrTable[] = [];
    let ink: OcrInkMask | null = null;
    for (const detector of this.detectors.tables) {
      for (const table of detector.detect(image, lines, found)) {
        if (regions.some(region => insideShare(table.box, region.box) > 0.5)) continue;
        const inside = lines.filter(line => insideShare(line.box, table.box) >= INSIDE_SHARE);
        const read = cellTexts(table, inside, page.direction === OcrDirection.RightToLeft);
        if (this.cellReader) ink ??= inkMask(image);
        const text = this.cellReader ? rereadWeakCells(table, inside, read.text, this.cellReader, ink) : read.text;
        taken([...read.used]);
        found.push(table);
        regions.push({ kind: OcrRegionKind.Table, box: table.box, lines: [...read.used], table, cellText: text });
      }
    }

    for (const box of this.chartCandidates(image, regions, lines)) {
      if (regions.some(region => region.kind === OcrRegionKind.Chart && insideShare(box, region.box) > 0.5)) continue;
      for (const detector of this.detectors.charts) {
        const chart = detector.detect(image, box, lines);
        if (!chart) continue;
        const area = grow(chart.box, Math.round((lines[0]?.box.height ?? 16) * CHART_MARGIN_LINES));
        const near = lines.filter(line => insideShare(line.box, area) >= INSIDE_SHARE);
        taken(near);
        regions.push({ kind: OcrRegionKind.Chart, box: union([chart.box, ...near.map(line => line.box)]), lines: near, chart });
        break;
      }
    }

    for (const detector of this.detectors.shapes) {
      for (const shape of detector.detect(image, lines)) {
        if (regions.some(region => insideShare(shape.box, region.box) > 0.5)) continue;
        const inside = lines.filter(line => insideShare(line.box, shape.box) >= INSIDE_SHARE);
        taken(inside);
        regions.push({ kind: OcrRegionKind.Shape, box: shape.box, lines: inside, shape });
      }
    }

    for (const box of this.pictureCandidates(image)) {
      if (regions.some(region => insideShare(box, region.box) > 0.5) || lines.some(line => insideShare(box, line.box) > 0.5)) continue;
      regions.push({ kind: OcrRegionKind.Image, box, lines: [], ...(looksLikeStamp(image, box) ? { stamp: true } : {}) });
    }

    for (const line of lines) regions.push({ kind: OcrRegionKind.Text, box: line.box, lines: [line] });

    return {
      width: image.width,
      height: image.height,
      direction: page.direction,
      regions: readingOrder(regions, page.direction === OcrDirection.RightToLeft),
    };
  }

  /**
   * Where a chart may be: blobs of series colours (bars joined along their baseline), then two
   * kinds of marks that never form such a blob: dark bars standing on one baseline, and the loose
   * dots of one colour. The later kinds are left out where a coloured blob already covers them.
   * A few passes over the page's pixels.
   */
  private chartCandidates(image: OcrImage, regions: readonly OcrRegion[], lines: readonly OcrLine[]): OcrBox[] {
    if (!this.detectors.charts.length) return [];
    const page: OcrBox = { x: 0, y: 0, width: image.width, height: image.height };
    const sizeable = (box: OcrBox) => Math.min(box.width, box.height) >= MIN_CHART_SIDE;
    const classes = colourClasses(image, page);
    const coloured = this.colouredParts(image, classes).filter(sizeable);
    const dark = joinAlignedBoxes(darkBarMarks(image, page, darkBarSide(lines)).map(mark => mark.box));
    const dotted = classes.flatMap(item => {
      const dots = scatterDots(item.mask, page);
      return dots ? [union(dots)] : [];
    });
    const others = [...dark, ...dotted].filter(sizeable).filter(box => !coloured.some(blob => insideShare(box, blob) > 0.5));
    return [...coloured, ...others].filter(box => !regions.some(region => insideShare(box, region.box) > 0.5));
  }

  private colouredParts(image: OcrImage, classes: readonly OcrColourClass[]): OcrBox[] {
    if (!classes.length) return [];
    const marks = new Uint8Array(image.width * image.height);
    for (const item of classes) for (let i = 0; i < marks.length; i++) marks[i] |= item.mask.data[i];
    const joined = this.close({ width: image.width, height: image.height, data: marks }, 12);
    return joinAlignedBoxes(maskComponents(joined, CHART_PART_SIDE));
  }

  /** Joins marks closer than `gap` pixels along rows, so the bars of one chart become one blob. */
  private close(mask: { width: number; height: number; data: Uint8Array }, gap: number) {
    const { width, height, data } = mask;
    const out = data.slice();
    for (let y = 0; y < height; y++) {
      let last = -1;
      for (let x = 0; x < width; x++) {
        if (!data[y * width + x]) continue;
        if (last >= 0 && x - last <= gap) out.fill(1, y * width + last, y * width + x);
        last = x;
      }
    }
    const columns = out.slice();
    for (let x = 0; x < width; x++) {
      let last = -1;
      for (let y = 0; y < height; y++) {
        if (!out[y * width + x]) continue;
        if (last >= 0 && y - last <= gap) for (let k = last; k < y; k++) columns[k * width + x] = 1;
        last = y;
      }
    }
    return { width, height, data: columns };
  }

  private pictureCandidates(image: OcrImage): OcrBox[] {
    return maskComponents(foregroundMask(image), MIN_IMAGE_SIDE);
  }
}
