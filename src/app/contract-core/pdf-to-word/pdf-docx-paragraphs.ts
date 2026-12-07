import type { DocxAlign, DocxFrame, DocxParagraph, DocxParagraphRun, DocxSourceLine, DocxSourcePage } from './pdf-docx.types';
import { layoutBlocks } from './pdf-docx-layout';
import { horizontalRules } from './pdf-docx-cell-lines';
import type { RuledBlock } from './models/layout-block.model';
import { specOfGrid, specOfRuled, tableParagraph } from './pdf-docx-tables';
import { attachTextBoxes } from './pdf-docx-boxes';
import { rotatedBoxes } from './pdf-docx-rotated';
import { asListItem } from './pdf-docx-lists';
import { parseMarker } from './pdf-docx-list-markers';
import { EDGE_TOLERANCE, FALLBACK_LINE_RATIO, MIN_INDENT, TALL_BOX } from './constants';
import type { Working } from './models/working-paragraph.model';
import type { Writable } from './types/writable.types';
import { exactLineHeight, lineBoxTop, linePitch, readingOrder, medianOf } from './pdf-docx-line-metrics';
import { centreOf } from './pdf-docx-layout-geometry';
import { isCentred } from './pdf-docx-text-area';
import { runsOfLine, mergeRuns, trimRuns, tabAfterMarker } from './pdf-docx-runs';
import { sharedRightEdges, onSameRow, mergedRtlPieces, joinedOnRow } from './pdf-docx-row-pieces';
import { isRunningText } from './pdf-docx-running-columns';
import { rightIndentOf, leadOf, alignOf, wrapRoomOf } from './pdf-docx-align';

export { runsOfLine, mergeRuns } from './pdf-docx-runs';

export { frameOf, isCentred } from './pdf-docx-text-area';

export { exactLineHeight, lineBoxTop, readingOrder } from './pdf-docx-line-metrics';

const MARKER =
  /^(?:\d{1,3}(?:\.\d{1,3})+\.?|[\d٠-٩۰-۹]{1,3}[.)\-]|\([\d٠-٩۰-۹]{1,3}\)|\(?[a-zA-Z][.)]|[ivxlcIVXLC]{1,6}[.)]|\(?[أ-ي][.)\-]|[•▪●○◦■□·\-–—*])(?=\s|$)/;

/** The list marker a text starts with ("1.", "a)", a bullet), or an empty string. */
export function markerOf(text: string): string {
  return MARKER.exec(text.trimStart())?.[0] ?? '';
}

const BREAK_MARGIN = 2;

/**
 * Whether the line above ended with room to spare for the first word of this one: text that wraps
 * takes every word that fits, so the PDF broke the line there on purpose and a new paragraph starts.
 * The room is measured to the furthest any line of the paragraph, or this line, runs.
 */
function brokenOnPurpose(above: readonly DocxSourceLine[], line: DocxSourceLine): boolean {
  const previous = above[above.length - 1];
  const text = line.text.trim();
  const word = text.split(/\s+/)[0] ?? '';
  if (!text.length || word.length === text.length) return false;
  const needed = (line.width * (word.length + 1)) / text.length + BREAK_MARGIN;
  const all = [...above, line];
  const room =
    line.dir === 'rtl'
      ? previous.x - Math.min(...all.map(l => l.x))
      : Math.max(...all.map(l => l.x + l.width)) - (previous.x + previous.width);
  return room > needed;
}

/** How close to the paper's edge a paragraph widened for its font may run, in points. */
const PAPER_EDGE = 9;

export interface ParagraphOptions {
  /** Set for the text of a table cell or a box: its lines have no margin to run into. */
  readonly confined?: boolean;
}

/**
 * A paragraph written as one paragraph per source line, so the copy cannot wrap it differently.
 * Each line keeps its own indent; a right-to-left line that was justified is distributed over the
 * width it had, its last line stays as it is.
 */
function linesAsParagraphs(lines: readonly DocxSourceLine[], made: DocxParagraph, frame: DocxFrame): Writable<DocxParagraph>[] {
  return lines.map((line, index) => {
    const last = index === lines.length - 1;
    const runs = trimRuns(mergeRuns(runsOfLine(line).map(run => ({ ...run, text: run.text.replace(/\u0640/g, '') }))));
    const lead = Math.max(0, leadOf(line, frame));
    const trail = line.dir === 'rtl' ? line.x - frame.left : frame.right - (line.x + line.width);
    let align: DocxAlign = made.align ?? 'left';
    if (align === 'both') align = line.dir === 'rtl' ? (last ? 'left' : 'distribute') : 'both';
    return {
      ...made,
      text: runs.map(run => run.text).join(''),
      runs,
      align,
      top: lineBoxTop(line, made.lineHeight ?? line.size),
      lineCount: 1,
      indent: lead >= MIN_INDENT ? Math.round(lead * 2) / 2 : 0,
      firstLine: 0,
      rightIndent: align === 'left' || align === 'center' ? undefined : Math.max(0, Math.round(trail * 2) / 2),
      tabs: undefined,
      markerTab: undefined,
      list: undefined,
      pageBreakBefore: false,
      spaceBefore: 0,
    };
  });
}

/**
 * Joins a page's lines into paragraphs: a line continues the one above when that line runs to the
 * right edge of the text (it wrapped), reads the same way, has about the same font size and
 * weight, does not start a list item, and is followed within a line's height. A short line (a
 * header, a label, a paragraph's last line) ends its paragraph. A line centred on the page stays
 * its own centred paragraph (a title). With a frame (the text area of the whole document) the
 * paragraphs also get their alignment, indents, exact line height and the space above them.
 */
export function paragraphsOf(
  page: DocxSourcePage,
  firstOfDocument = true,
  frame?: DocxFrame, options: ParagraphOptions = {}): DocxParagraph[] {
  const boxed = new Set((page.textBoxes ?? []).flatMap(box => box.lines));
  const lines = readingOrder(page.lines.filter(line => line.text.trim() && !boxed.has(line)));
  const textWidth = Math.max(0, ...lines.map(line => line.width));
  const textRight = Math.max(0, ...lines.map(line => line.x + line.width));
  const edge = frame?.right ?? textRight;
  const sharedEdges = sharedRightEdges(lines);
  const sharedLeftEdges = sharedRightEdges(lines, 'rtl');
  const groups: Working[] = [];
  const blocks = frame ? layoutBlocks(lines, frame, page.width, page.ruledTables, horizontalRules(page.shapes ?? [])) : [{ kind: 'flow' as const, lines }];
  for (const block of blocks) {
    if (block.kind === 'grid') {
      groups.push({ lines: block.lines, center: false, marker: '', tabs: [], grid: block });
      continue;
    }
    if (block.kind === 'ruled') {
      groups.push({ lines: block.lines, center: false, marker: '', tabs: [], ruled: block });
      continue;
    }
    for (const line of mergedRtlPieces(block.lines)) {
    const group = groups.at(-1)?.grid || groups.at(-1)?.ruled ? undefined : groups.at(-1);
    const previous = group?.lines.at(-1);
    if (frame && group && previous && onSameRow(previous, line)) {
      group.lines[group.lines.length - 1] = joinedOnRow(previous, line);
      group.tabs.push(Math.round((line.x - frame.left) * 2) / 2);
      continue;
    }
    const center = isCentred(line, page.width, frame);
    const marker = markerOf(line.text);
    const gap = previous ? line.y - (previous.y + previous.height) + Math.max(0, previous.height - previous.size * TALL_BOX) : 0;
    const reachesEdge =
      !!previous &&
      (previous.width >= textWidth * 0.75 ||
        (previous.dir === 'rtl'
          ? sharedLeftEdges.some(shared => Math.abs(previous.x - shared) <= EDGE_TOLERANCE / 2) ||
            (frame && previous.x <= frame.left + Math.max(8, (edge - frame.left) * 0.04))
          : sharedEdges.some(shared => Math.abs(previous.x + previous.width - shared) <= EDGE_TOLERANCE / 2) ||
            (frame && previous.x + previous.width >= edge - Math.max(8, (edge - frame.left) * 0.04))));
    const joins =
      !!group &&
      !!previous &&
      reachesEdge &&
      !brokenOnPurpose(group.lines, line) &&
      !center &&
      !group.center &&
      !marker &&
      !group.tabs.length &&
      previous.dir === line.dir &&
      !!previous.bold === !!line.bold &&
      Math.abs(previous.size - line.size) <= Math.max(previous.size, line.size) * 0.15 &&
      gap >= -line.size * 0.3 &&
      gap < line.size * 0.6;
    if (joins) group.lines.push(line);
    else groups.push({ lines: [line], center, marker, tabs: [] });
    }
  }

  const pitches = groups
    .filter(g => !g.grid && !g.ruled && g.lines.length > 1)
    .map(g => linePitch(g.lines) / g.lines[0].size);
  const ratio = Math.min(2, Math.max(1, medianOf(pitches) || FALLBACK_LINE_RATIO));

  const built: Writable<DocxParagraph>[] = groups.map((w, at) => {
    if (frame && (w.grid || w.ruled)) {
      const content = (cellLines: readonly DocxSourceLine[], cellFrame: DocxFrame) =>
        paragraphsOf({ ...page, lines: cellLines, shapes: undefined, ruledTables: undefined, textBoxes: undefined, rotated: undefined }, true, cellFrame, {
          confined: true,
        });
      const rtl = w.lines.length > 0 && w.lines.filter(l => l.dir === 'rtl').length * 2 > w.lines.length;
      const spec = w.grid ? specOfGrid(w.grid) : specOfRuled((w.ruled as RuledBlock).table, rtl);
      const made = tableParagraph(spec, frame, content);
      return w.grid && isRunningText(w.grid) && made.table ? { ...made, table: { ...made.table, flow: true } } : made;
    }
    const first = w.lines[0];
    // A paragraph of one line has no step of its own, so it takes the page's usual one, but no more
    // than the step down to the line under it: list items set closer than the body text would
    // otherwise each push the next one down.
    const under = groups[at + 1];
    const below = under && !under.grid && !under.ruled ? centreOf(under.lines[0]) - centreOf(first) : 0;
    const single = below > 0 ? Math.min(first.size * ratio, Math.max(first.size, below))
        : first.size * ratio;
    const pitch = w.lines.length > 1 ? linePitch(w.lines) : single;
    const lineHeight = Math.round(pitch * 2) / 2;
    const base: DocxParagraph = {
      text: w.lines.map(l => l.text.trim()).join(' '),
      size: first.size,
      dir: first.dir,
      bold: !!first.bold,
      center: w.center,
      spaceBefore: 0,
      pageBreakBefore: false,
      top: lineBoxTop(first, lineHeight),
      lineHeight,
      lineCount: w.lines.length,
    };
    if (!frame) return base;

    const align = alignOf(w, frame, first.dir);
    let indent = 0;
    let firstLine = 0;
    let firstLeadOfItem = 0;
    let textLeadOfItem: number | null = null;
    if (!w.center && align !== 'right') {
      const firstLead = leadOf(first, frame);
      firstLeadOfItem = firstLead;
      let textLead = firstLead;
      if (w.lines.length > 1) textLead = medianOf(w.lines.slice(1).map(l => leadOf(l, frame)));
      else if (w.tabs.length && first.dir === 'ltr') textLead = w.tabs[0];
      // An item of one line shows where its text starts by the gap after its marker.
      else if (w.marker && first.dir === 'ltr' && first.stops?.length && first.stops[0].at <= w.marker.trim().length) textLead = first.stops[0].x - frame.left;
      else if (w.marker && first.runs && first.runs.length > 1 && first.runs[0].text.trim() === w.marker) {
        const next = first.runs[1];
        textLead = leadOf({ ...first, x: next.x, width: next.width }, frame);
      }
      textLeadOfItem = textLead > firstLead ? textLead : null;
      const hanging = textLead - firstLead;
      if (Math.abs(hanging) > MIN_INDENT) {
        indent = textLead;
        firstLine = -hanging;
      } else indent = firstLead;
    }
    indent = Math.max(0, indent);
    const writtenIndent = indent >= MIN_INDENT ? Math.round(indent * 2) / 2 : 0;
    const writtenFirstLine = Math.abs(firstLine) >= MIN_INDENT ? Math.round(firstLine * 2) / 2 : 0;
    let rightIndent = rightIndentOf(w, align, frame);
    const width = frame.right - frame.left - writtenIndent;
    const paper = options.confined ? 0 : Math.max(0, (first.dir === 'rtl' ? frame.left : page.width - frame.right) - PAPER_EDGE);
    const room = width - (rightIndent ?? 0);
    // A justified paragraph shows its trailing edge, so that edge is not moved to change where its lines break.
    const ragged = align === 'left' && !w.marker && !w.tabs.length;
    const wrap = ragged ? wrapRoomOf(w.lines, room, writtenFirstLine, width + paper) : null;
    if (wrap && wrap.room !== room) rightIndent = Math.round((width - wrap.room) * 2) / 2 || undefined;
    const keepLines = !!wrap?.keepLines;

    const parts: DocxParagraphRun[] = [];
    w.lines.forEach((line, index) => {
      const lineRuns = runsOfLine(line).map(run => ({
        ...run,
        text: run.text.replace(/\u0640/g, ''),
      }));
      if (index && parts.length && lineRuns.length) {
        const last = parts[parts.length - 1];
        if (keepLines) {
          parts[parts.length - 1] = { ...last, text: last.text.trimEnd() };
          lineRuns[0] = { ...lineRuns[0], text: lineRuns[0].text.trimStart() };
          parts.push({
            ...last,
            footnoteId: undefined,
            shade: undefined,
            underline: undefined,
            text: '\n',
          });
        } else if (!/\s$/.test(last.text) && !/^\s/.test(lineRuns[0].text)) {
          if (last.footnoteId !== undefined) parts.push({ ...last, footnoteId: undefined, text: ' ' });
          else parts[parts.length - 1] = { ...last, text: `${last.text} ` };
        }
      }
      parts.push(...lineRuns);
    });
    let runs = trimRuns(mergeRuns(parts));
    let markerTab: number | undefined;
    if (w.marker && firstLine < -MIN_INDENT) {
      runs = tabAfterMarker(runs, w.marker.length);
      markerTab = indent;
    }
    const plain: DocxParagraph = {
      ...base,
      text: runs.map(r => r.text).join(''),
      runs,
      align,
      tabs: w.tabs.length ? w.tabs : undefined,
      rightIndent,
      indent: writtenIndent,
      firstLine: writtenFirstLine,
      markerTab,
    };
    const marker = w.marker && !w.center && align !== 'right' ? parseMarker(w.marker) : null;
    if (!marker) return plain;
    return asListItem(plain, {
      marker,
      markerLength: w.marker.length,
      firstLead: firstLeadOfItem,
      textLead: textLeadOfItem,
    });
  });

  const paragraphs: Writable<DocxParagraph>[] = built.flatMap((made, at) => {
    const w = groups[at];
    return page.hardBreaks && frame && !w.grid && !w.ruled && w.lines.length > 1 ? linesAsParagraphs(w.lines, made, frame) : [made];
  });

  if (!options.confined) {
    const bottomOf = (p: Writable<DocxParagraph>): number | undefined => {
      if (p.top === undefined) return undefined;
      if (p.table) return p.top + p.table.rows.reduce((sum, row) => sum + row.height, 0);
      return p.top + exactLineHeight(p) * (p.lineCount ?? 1);
    };
    paragraphs.forEach((p, index) => {
      const previous = paragraphs[index - 1];
      const prevBottom = previous ? bottomOf(previous) : undefined;
      if (prevBottom !== undefined && p.top !== undefined) {
        const extra = p.top - prevBottom;
        p.spaceBefore = extra > 0 ? Math.round(Math.min(extra, 300) * 20) / 20 : 0;
      } else if (!previous && frame && p.top !== undefined) {
        const extra = p.top - frame.top;
        p.spaceBefore = extra > 0 ? Math.round(Math.min(extra, 400) * 20) / 20 : 0;
      }
    });
  }

  if (frame && (page.textBoxes?.length || page.rotated?.length)) {
    const withBoxes = attachTextBoxes(
      paragraphs,
      page.textBoxes ?? [],
      (boxLines, boxFrame) =>
        paragraphsOf({ ...page, lines: boxLines, shapes: undefined, ruledTables: undefined, textBoxes: undefined, rotated: undefined }, true, boxFrame, {
          confined: true,
        }),
      rotatedBoxes(page.rotated ?? [])
    );
    paragraphs.splice(0, paragraphs.length, ...(withBoxes as Writable<DocxParagraph>[]));
  }

  if (!firstOfDocument) {
    if (paragraphs.length) paragraphs[0] = { ...paragraphs[0], pageBreakBefore: true };
    else
      paragraphs.push({
        text: '',
        size: 12,
        dir: 'rtl',
        bold: false,
        center: false,
        spaceBefore: 0,
        pageBreakBefore: true,
      });
  }
  return paragraphs;
}
