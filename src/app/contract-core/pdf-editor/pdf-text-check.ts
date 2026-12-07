import type { PageTextLine } from './models/text-edit-page-text-line.model';
import type { TextIssueKind } from './types/text-check-text-issue-kind.types';
import { TEXT_ISSUE_KINDS } from './constants/text-check.constants';
import type { TextIssue } from './models/text-check-text-issue.model';

const PUNCTUATION = ',.;:!?،؛؟';
const LETTER = 'A-Za-z\\u00c0-\\u024f\\u0600-\\u06ff';
const WESTERN_DIGIT = /[0-9]/;
const ARABIC_DIGIT = /[٠-٩۰-۹]/;
const PAIRS: readonly [string, string][] = [
  ['(', ')'],
  ['[', ']'],
  ['{', '}'],
  ['«', '»'],
  ['“', '”'],
];

/** Every problem found on one line of a page. */
export function checkLine(line: PageTextLine, page: number): TextIssue[] {
  const text = line.text;
  const issues: TextIssue[] = [];
  const add = (kind: TextIssueKind, start: number, end: number, fixed: string | null): void => {
    issues.push({ id: `${page}:${Math.round(line.y)}:${Math.round(line.x)}:${kind}:${start}`, kind, page, line, start, end, fixed });
  };

  const spaced = line.spaced ?? text;
  for (const m of spaced.matchAll(/(\S)( {2,})(?=\S)/g)) {
    const start = m.index! + 1;
    add('doubleSpace', start, start + m[2].length, spaced.slice(0, start) + ' ' + spaced.slice(start + m[2].length));
  }

  const repeated = new RegExp(`(^|[^${LETTER}])([${LETTER}]{2,})\\s+\\2(?![${LETTER}])`, 'giu');
  for (const m of text.matchAll(repeated)) {
    const wordStart = m.index! + m[1].length;
    const firstEnd = wordStart + m[2].length;
    const end = m.index! + m[0].length;
    if (/^\d+$/.test(m[2])) continue;
    add('repeatedWord', wordStart, end, text.slice(0, firstEnd) + text.slice(end));
  }

  const before = new RegExp(`([${LETTER}0-9])(\\s+)([${escape(PUNCTUATION)}])`, 'gu');
  for (const m of text.matchAll(before)) {
    const start = m.index! + m[1].length;
    const end = start + m[2].length;
    add('spaceBeforePunctuation', start, end + 1, text.slice(0, start) + text.slice(end));
  }

  const after = new RegExp(`([${LETTER}])([,;!?،؛؟])(?=[${LETTER}])`, 'gu');
  for (const m of text.matchAll(after)) {
    const at = m.index! + m[1].length + 1;
    add('missingSpaceAfterPunctuation', at - 1, at + 1, text.slice(0, at) + ' ' + text.slice(at));
  }

  for (const m of text.matchAll(/([.!?])\s+([a-z])/g)) {
    const at = m.index! + m[0].length - 1;
    const previous = text.slice(0, m.index!).split(/\s/).pop() ?? '';
    if (/^(e\.g|i\.e|etc|vs|no|art|p)$/i.test(previous)) continue;
    add('lowercaseSentence', at, at + 1, text.slice(0, at) + text[at].toUpperCase() + text.slice(at + 1));
  }

  if (WESTERN_DIGIT.test(text) && ARABIC_DIGIT.test(text)) {
    const western = (text.match(/[0-9]/g) ?? []).length;
    const arabic = (text.match(/[٠-٩۰-۹]/g) ?? []).length;
    const first = text.search(western >= arabic ? ARABIC_DIGIT : WESTERN_DIGIT);
    add('mixedDigits', first, first + 1, western >= arabic ? toWestern(text) : toArabic(text));
  }

  for (const [open, close] of PAIRS) {
    const opens = text.split(open).length - 1;
    const closes = text.split(close).length - 1;
    if (opens !== closes) {
      const at = opens > closes ? text.lastIndexOf(open) : text.indexOf(close);
      add('unbalancedBrackets', at, at + 1, null);
      break;
    }
  }
  const quotes = text.split('"').length - 1;
  if (quotes % 2 === 1 && !issues.some(issue => issue.kind === 'unbalancedBrackets')) {
    const at = text.lastIndexOf('"');
    add('unbalancedBrackets', at, at + 1, null);
  }
  return issues;
}

/** Every problem on the given pages, page by page and top to bottom. */
export function checkLines(pages: readonly { page: number; lines: readonly PageTextLine[] }[]): TextIssue[] {
  return pages.flatMap(({ page, lines }) => lines.flatMap(line => checkLine(line, page)));
}

/** The issues grouped by kind, in the order the check panel lists them, empty kinds left out. */
export function groupIssues(issues: readonly TextIssue[]): { kind: TextIssueKind; issues: TextIssue[] }[] {
  return TEXT_ISSUE_KINDS.map(kind => ({ kind, issues: issues.filter(issue => issue.kind === kind) })).filter(group => group.issues.length);
}

/** The line with every fixable problem corrected; problems only a person can fix are left. */
export function fixLine(text: string, issues: readonly TextIssue[]): string {
  const first = issues[0];
  if (!first) return text;
  let result = text;
  // One fix can reveal another ("a ,b" becomes "a,b", now missing its space), so fix until clean.
  for (let pass = 0; pass < 20; pass++) {
    const next = checkLine({ ...first.line, text: result, spaced: undefined }, first.page).find(issue => issue.fixed !== null);
    if (!next) break;
    result = next.fixed!;
  }
  return result;
}

function toWestern(text: string): string {
  return text.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0));
}

function toArabic(text: string): string {
  return text.replace(/[0-9]/g, d => String.fromCharCode(0x0660 + Number(d)));
}

function escape(chars: string): string {
  return chars.replace(/[-\\\]^]/g, '\\$&');
}
