import { CompareMedia, compareBlocks } from './compare';
import { strongDirection } from './direction';
import { Block, cloneBlocks, Inline, paragraphList, paragraphText } from './model';
import { isDeleted, revisionWrap } from './revisions';
import { attr } from './xml';
import { ReportKind } from './compare-report.enum';

export { ReportKind };

export interface ReportSegment {
  text: string;
  kind: ReportKind;
}

export interface ReportParagraph {
  segments: ReportSegment[];
  rtl: boolean;
}

/** The differences between two versions, for a printable report. */
export interface CompareReport {
  /** Changed paragraphs only, each in full with its changes marked. */
  paragraphs: ReportParagraph[];
  insertions: number;
  deletions: number;
  insertedWords: number;
  deletedWords: number;
}

const WORDS = /[\p{L}\p{N}]+/gu;
function countWords(s: string): number {
  let n = 0;
  WORDS.lastIndex = 0;
  while (WORDS.exec(s)) n++;
  return n;
}

/** Pictures play no part in the report: they never match, and none is shown. */
const NO_MEDIA: CompareMedia = {
  oldKey: r => 'old:' + r,
  curKey: r => 'cur:' + r,
  adopt: () => null,
};

function inlineText(i: Inline): string {
  if (i.kind === 'text') return i.text;
  if (i.kind === 'tab') return '\t';
  if (i.kind === 'break') return ' ';
  if (i.kind === 'sym') return i.display;
  return '';
}

/**
 * Compares the old body with the current one on copies (neither document changes) and lists every
 * changed paragraph with its inserted and deleted text. Text already deleted by a tracked change
 * in the current document is not part of it and is left out; only this comparison's own marks count.
 */
export function compareReport(
  oldBody: Block[],
  curBody: Block[],
  media: CompareMedia = NO_MEDIA
): CompareReport {
  const marker = `report:${Date.now()}:${Math.random()}`;
  const cur = cloneBlocks(curBody);
  for (const p of paragraphList(cur)) p.inlines = p.inlines.filter(i => !isDeleted(i.wrap));
  const merged = compareBlocks(oldBody, cur, marker, media);
  const report: CompareReport = {
    paragraphs: [],
    insertions: 0,
    deletions: 0,
    insertedWords: 0,
    deletedWords: 0,
  };
  for (const p of paragraphList(merged)) {
    const segments: ReportSegment[] = [];
    let changed = false;
    let last: ReportKind | null = null;
    for (const i of p.inlines) {
      const text = inlineText(i);
      if (!text) continue;
      const rev = revisionWrap(i.wrap);
      const ours = rev && attr(rev.el, 'author') === marker;
      const kind: ReportKind =
        !rev || !ours
          ? ReportKind.Same
          : rev.el.localName === ReportKind.Del || rev.el.localName === 'moveFrom'
            ? ReportKind.Del
            : ReportKind.Ins;
      if (kind !== ReportKind.Same) {
        changed = true;
        if (kind !== last) report[kind === ReportKind.Ins ? 'insertions' : 'deletions']++;
        report[kind === ReportKind.Ins ? 'insertedWords' : 'deletedWords'] += countWords(text);
      }
      const prev = segments[segments.length - 1];
      if (prev?.kind === kind) prev.text += text;
      else segments.push({ text, kind });
      last = kind;
    }
    if (changed)
      report.paragraphs.push({ segments, rtl: strongDirection(paragraphText(p)) === 'rtl' });
  }
  return report;
}
