import type { DocxListMarker, DocxParagraph, DocxParagraphRun } from './pdf-docx.types';

const LEVEL_TOLERANCE = 6;
const DEFAULT_STEP = 36;
const LEVEL_COUNT = 9;

/** The text of a numbering level for a marker: the punctuation around the level's number. */
function levelText(marker: DocxListMarker, level: number): string {
  if (marker.format === 'bullet') return marker.bullet;
  if (marker.depth > 1)
    return `${Array.from({ length: marker.depth }, (_, i) => `%${i + 1}`).join('.')}${marker.close}`;
  return `${marker.open}%${level + 1}${marker.close}`;
}

interface LevelDefinition {
  marker: DocxListMarker;
  indent: number;
  hanging: number;
  start: number;
  bold: boolean;
}

interface ListDefinition {
  numId: number;
  levels: Map<number, LevelDefinition>;
  lastValue: Map<number, number>;
}

/** The paragraphs in document order, a table's cells included; null marks the edges of a table. */
function walk(paragraphs: readonly DocxParagraph[], visit: (p: DocxParagraph | null) => void): void {
  for (const p of paragraphs) {
    for (const box of p.boxes ?? []) {
      visit(null);
      walk(box.paragraphs, visit);
      visit(null);
    }
    if (p.table) {
      visit(null);
      for (const row of p.table.rows) for (const cell of row.cells) walk(cell.paragraphs, visit);
      visit(null);
    } else visit(p);
  }
}

function consecutive(a: DocxListMarker, b: DocxListMarker): boolean {
  if (a.format === 'bullet' || b.format === 'bullet') return a.format === b.format && a.bullet === b.bullet;
  return a.format === b.format && Math.abs(a.value - b.value) === 1;
}

/** Items marked only by a letter, numeral or dash stay list items when a neighbour is an item of the same kind. */
function dropLoneItems(order: readonly (DocxParagraph | null)[]): void {
  order.forEach((p, i) => {
    const item = p?.list;
    if (!p || !item?.marker.weak) return;
    const near = [order[i - 1], order[i + 1]].some(q => q?.list && consecutive(item.marker, q.list.marker));
    if (!near) Object.assign(p, item.fallback, { list: undefined, spaceBefore: p.spaceBefore, pageBreakBefore: p.pageBreakBefore });
  });
}

/** The nesting level of each item of a stretch, by where its marker starts. */
function levelsOf(run: readonly DocxParagraph[]): number[] {
  const leads = [...new Set(run.map(p => Math.round((p.list?.lead ?? 0) / LEVEL_TOLERANCE)))].sort((a, b) => a - b);
  return run.map(p => {
    const marker = p.list?.marker;
    if (marker && marker.depth > 1) return Math.min(LEVEL_COUNT - 1, marker.depth - 1);
    return Math.min(LEVEL_COUNT - 1, leads.indexOf(Math.round((p.list?.lead ?? 0) / LEVEL_TOLERANCE)));
  });
}

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function levelXml(index: number, def: LevelDefinition | undefined): string {
  const marker = def?.marker;
  const format = marker?.format ?? 'decimal';
  const text = marker ? levelText(marker, index) : `%${index + 1}.`;
  const indent = Math.round((def?.indent ?? DEFAULT_STEP * (index + 1)) * 20);
  const hanging = Math.round((def?.hanging ?? 18) * 20);
  let rPr = '';
  if (format === 'bullet') rPr = '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:hint="default"/></w:rPr>';
  else if (def?.bold) rPr = '<w:rPr><w:b/></w:rPr>';
  return (
    `<w:lvl w:ilvl="${index}"><w:start w:val="${def?.start ?? 1}"/><w:numFmt w:val="${format}"/>` +
    `<w:lvlText w:val="${escape(text)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${indent}" w:hanging="${hanging}"/></w:pPr>${rPr}</w:lvl>`
  );
}

function stretchesOf(order: readonly (DocxParagraph | null)[]): DocxParagraph[][] {
  const stretches: DocxParagraph[][] = [];
  let open = false;
  for (const p of order) {
    if (!p?.list) {
      open = false;
      continue;
    }
    if (open) stretches[stretches.length - 1].push(p);
    else stretches.push([p]);
    open = true;
  }
  return stretches;
}

const sameKind = (a: DocxListMarker, b: DocxListMarker): boolean =>
  a.format === b.format && (a.format !== 'bullet' || a.bullet === b.bullet);

/** A stretch cut where an item starts a list of another kind than the last item of its level. */
function splitByKind(run: readonly DocxParagraph[]): DocxParagraph[][] {
  const parts: DocxParagraph[][] = [];
  const levels = levelsOf(run);
  let kinds = new Map<number, DocxListMarker>();
  let current: DocxParagraph[] = [];
  run.forEach((p, i) => {
    const marker = p.list?.marker;
    if (!marker) return;
    const seen = kinds.get(levels[i]);
    if (seen && !sameKind(seen, marker)) {
      parts.push(current);
      current = [];
      kinds = new Map();
    }
    kinds.set(levels[i], marker);
    current.push(p);
  });
  if (current.length) parts.push(current);
  return parts;
}

/**
 * Gives the paragraphs that carry a list marker their Word list: items of consecutive paragraphs
 * share a list, a later stretch carries on a list whose numbers it continues, nesting follows the
 * markers' indents. Returns the word/numbering.xml part, or an empty string without lists.
 */
export function numberLists(blocks: readonly (readonly DocxParagraph[])[]): string {
  const order: (DocxParagraph | null)[] = [];
  for (const block of blocks) walk(block, p => order.push(p));
  dropLoneItems(order);

  const lists: ListDefinition[] = [];
  for (const run of stretchesOf(order).flatMap(splitByKind)) {
    const levels = levelsOf(run);
    const first = run[0].list;
    if (!first) continue;
    const previous =
      first.marker.format === 'bullet' || first.marker.value <= 1
        ? undefined
        : lists.find(
            list =>
              list.levels.get(levels[0])?.marker.format === first.marker.format &&
              (list.lastValue.get(levels[0]) ?? 0) + 1 === first.marker.value
          );
    const list: ListDefinition = previous ?? { numId: lists.length + 1, levels: new Map(), lastValue: new Map() };
    if (!previous) lists.push(list);
    run.forEach((p, i) => {
      const item = p.list;
      if (!item) return;
      const level = levels[i];
      if (!list.levels.has(level))
        list.levels.set(level, {
          marker: item.marker,
          indent: item.textLead,
          hanging: Math.max(1, item.textLead - item.lead),
          start: item.marker.value,
          bold: item.bold,
        });
      list.lastValue.set(level, item.marker.value);
      for (const deeper of [...list.lastValue.keys()]) if (deeper > level) list.lastValue.delete(deeper);
      item.numId = list.numId;
      item.level = level;
    });
  }
  if (!lists.length) return '';
  const abstracts = lists.map(
    list =>
      `<w:abstractNum w:abstractNumId="${list.numId}"><w:multiLevelType w:val="multilevel"/>` +
      Array.from({ length: LEVEL_COUNT }, (_, i) => levelXml(i, list.levels.get(i))).join('') +
      '</w:abstractNum>'
  );
  const nums = lists.map(list => `<w:num w:numId="${list.numId}"><w:abstractNumId w:val="${list.numId}"/></w:num>`);
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    abstracts.join('') +
    nums.join('') +
    '</w:numbering>'
  );
}

const MIN_HANGING = 14;
const MARKER_EM = 0.6;

/** The runs without the marker the text starts with and the white space after it. */
export function withoutMarker(runs: readonly DocxParagraphRun[], markerLength: number): DocxParagraphRun[] {
  let skip = markerLength;
  let leading = true;
  const out: DocxParagraphRun[] = [];
  for (const run of runs) {
    let text = '';
    for (const ch of run.text) {
      if (skip > 0) {
        skip--;
        continue;
      }
      if (leading && /\s/.test(ch)) continue;
      leading = false;
      text += ch;
    }
    if (text) out.push({ ...run, text });
  }
  return out;
}

export interface ListCandidate {
  readonly marker: DocxListMarker;
  readonly markerLength: number;
  /** Where the first line starts, in points from the leading edge. */
  readonly firstLead: number;
  /** Where the text after the marker starts when the PDF shows it (a tab stop, wrapped lines), else null. */
  readonly textLead: number | null;
}

/**
 * The paragraph as an item of a Word list: the marker leaves the text, the paragraph hangs from
 * the marker's place. The plain paragraph rides along for when the item turns out to be alone.
 */
export function asListItem(plain: DocxParagraph, candidate: ListCandidate): DocxParagraph {
  const { marker, firstLead } = candidate;
  const estimated = Math.max(MIN_HANGING, plain.size * MARKER_EM * (candidate.markerLength + 1));
  const textLead = candidate.textLead !== null && candidate.textLead - firstLead >= 3 ? candidate.textLead : firstLead + estimated;
  const runs = withoutMarker(plain.runs ?? [], candidate.markerLength);
  if (!runs.length) return plain;
  const indent = Math.round(textLead * 2) / 2;
  return {
    ...plain,
    text: runs.map(run => run.text).join(''),
    runs,
    tabs: undefined,
    markerTab: undefined,
    indent,
    firstLine: -(Math.round((textLead - firstLead) * 2) / 2),
    list: { marker, lead: firstLead, textLead: indent, bold: !!plain.runs?.[0]?.bold, fallback: plain },
  };
}
