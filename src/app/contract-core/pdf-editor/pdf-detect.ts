import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { overlaps } from './pdf-geometry';
import { PdfRect } from './models/geometry-pdf-rect.model';
import { PdfSize } from './models/geometry-pdf-size.model';
import type { DetectedField } from './models/detected-field.model';
import { ONE_PER_PAGE, ONE_PER_DOCUMENT } from './constants/detect.constants';
import type { PdfTextItem } from './models/detect-pdf-text-item.model';
import type { Cue } from './models/detect-cue.model';

/**
 * Suggestions that the field rules would accept, so none is offered only to be refused: one
 * signature and one initials per page, one QR code in all, and none the screen's own check
 * (`allowed`, for the selected recipient's existing fields) turns down. The first one wins.
 */
export function withinFieldRules(
  found: readonly DetectedField[],
  allowed?: ((type: FieldType, page: number) => boolean) | null
): DetectedField[] {
  const seen = new Set<string>();
  return found.filter(item => {
    const key = ONE_PER_PAGE.has(item.type)
      ? item.type + '@' + item.page
      : ONE_PER_DOCUMENT.has(item.type)
        ? item.type
        : null;
    if (key !== null && seen.has(key)) return false;
    if (allowed && !allowed(item.type, item.page)) return false;
    if (key !== null) seen.add(key);
    return true;
  });
}

/** Words that usually sit next to a place to fill in, in English and Arabic; first match wins. */
const CUES: readonly Cue[] = [
  { pattern: /\b(signature|signed by|sign here)\b|التوقيع|توقيع/i, type: FieldType.Signature },
  { pattern: /\binitials?\b|الأحرف الأولى/i, type: FieldType.Initials },
  { pattern: /\bstamp\b|\bseal\b|الختم|ختم/i, type: FieldType.Stamp },
  { pattern: /\blogo\b|\bphoto\b|\bimage\b|الشعار|شعار|الصورة/i, type: FieldType.Image },
  { pattern: /\bhijri\b|هجري/i, type: FieldType.HijriDate },
  { pattern: /\bdate\b|التاريخ/i, type: FieldType.SignDate },
  { pattern: /\be-?mail\b|البريد/i, type: FieldType.Email },
  { pattern: /\b(mobile|phone)\b|الجوال|الهاتف/i, type: FieldType.Mobile },
  { pattern: /\bjob title\b|\bposition\b|المسمى الوظيفي|المنصب/i, type: FieldType.JobTitle },
  { pattern: /\bcompany\b|\bcorporation\b|الشركة|المؤسسة/i, type: FieldType.Company },
  { pattern: /\b(full )?name\b|الاسم/i, type: FieldType.FullName },
];

/** A ballot-box glyph or an empty "[ ]" marks a tick box. */
const TICK_BOX = /[☐□▢❏❑]|\[\s\]/;

/** A run of underscores, dots or ellipses is a blank line to fill. */
const BLANK = /_{4,}|\.{6,}|…{3,}/;
const ARABIC = /[؀-ۿ]/;

const SIZES: Partial<Record<FieldType, PdfSize>> = {
  [FieldType.Signature]: { width: 160, height: 40 },
  [FieldType.Initials]: { width: 80, height: 30 },
  [FieldType.Stamp]: { width: 90, height: 90 },
  [FieldType.Image]: { width: 100, height: 50 },
  [FieldType.Checkbox]: { width: 20, height: 20 },
  [FieldType.QrCode]: { width: 90, height: 90 },
};
const DEFAULT_SIZE: PdfSize = { width: 170, height: 24 };

/** The size a new field of this type starts at. */
export function suggestedSize(type: FieldType): PdfSize {
  return SIZES[type] ?? DEFAULT_SIZE;
}
const MIN_BLANK_WIDTH = 70;
const MAX_BLANK_WIDTH = 260;
const LABEL_MAX_CHARS = 24;
const GAP = 6;

/** A label with neither a blank line nor a trailing colon is only a weak sign of a field. */
export function isUncertain(hasBlank: boolean, label: string): boolean {
  return !hasBlank && !/[:：]\s*$/.test(label);
}

const TICK_SIZE = 14;

function tickBoxField(item: PdfTextItem, page: number, size: PdfSize): DetectedField {
  const [, , , , x, baseline] = item.transform;
  const lineHeight = Math.max(item.height, 10);
  const top = size.height - baseline - lineHeight * 0.35 - TICK_SIZE / 2;
  return {
    page,
    type: FieldType.Checkbox,
    uncertain: true,
    label: item.str.replace(TICK_BOX, '').trim().slice(0, 40) || 'Checkbox',
    x: Math.max(0, Math.min(size.width - TICK_SIZE, x)),
    y: Math.max(0, Math.min(size.height - TICK_SIZE, top)),
    width: TICK_SIZE,
    height: TICK_SIZE,
  };
}

/** Uncertain suggestions first, so review reaches the likeliest mistakes first; otherwise in order. */
export function uncertainFirst<T extends { uncertain?: boolean }>(found: readonly T[]): T[] {
  return [...found.filter(f => f.uncertain), ...found.filter(f => !f.uncertain)];
}

/**
 * Suggests fields on one page: where a cue word ("Signature:", "التاريخ") is followed by a blank
 * on the same line, or reads like a label. Words inside a running paragraph are skipped.
 */
export function detectOnPage(
  items: readonly PdfTextItem[],
  page: number,
  size: PdfSize
): DetectedField[] {
  const texts = items.filter(item => item.str?.trim());
  const found: DetectedField[] = [];
  for (const item of texts) {
    if (TICK_BOX.test(item.str)) {
      found.push(tickBoxField(item, page, size));
      continue;
    }
    const cue = CUES.find(c => c.pattern.test(item.str));
    if (!cue) continue;
    const [, , , , x, baseline] = item.transform;
    const lineHeight = Math.max(item.height, 10);
    const rtl = ARABIC.test(item.str);
    const blank = texts
      .filter(
        other =>
          other !== item &&
          Math.abs(other.transform[5] - baseline) < lineHeight * 0.6 &&
          BLANK.test(other.str) &&
          (rtl ? other.transform[4] < x : other.transform[4] >= x + item.width - 1)
      )
      .sort((a, b) => Math.abs(a.transform[4] - x) - Math.abs(b.transform[4] - x))[0];
    const label = item.str.trim();
    const labelLike = !!blank || /[:：]\s*$/.test(label) || label.length <= LABEL_MAX_CHARS;
    if (!labelLike) continue;

    const box = SIZES[cue.type] ?? DEFAULT_SIZE;
    const width = blank
      ? Math.min(MAX_BLANK_WIDTH, Math.max(MIN_BLANK_WIDTH, blank.width))
      : box.width;
    const height = box.height;
    const left = blank
      ? blank.transform[4]
      : rtl
        ? x - width - GAP
        : x + item.width + GAP;
    const top = size.height - baseline - lineHeight * 0.35 - height / 2;
    found.push({
      page,
      type: cue.type,
      uncertain: isUncertain(!!blank, label),
      label: label.replace(/[:：_.…]+/g, '').trim().slice(0, 40),
      x: Math.max(0, Math.min(size.width - width, left)),
      y: Math.max(0, Math.min(size.height - height, top)),
      width,
      height,
    });
  }
  return found;
}

/**
 * Drops suggestions that would cover a field already placed, or another suggestion on the same
 * page (the first one wins), so accepting all of them never stacks fields.
 */
export function freshDetections(
  found: readonly DetectedField[],
  placed: readonly (PdfRect & { page: number })[]
): DetectedField[] {
  const kept: DetectedField[] = [];
  for (const candidate of found) {
    const taken = [...placed, ...kept].some(
      other => other.page === candidate.page && overlaps(candidate, other)
    );
    if (!taken) kept.push(candidate);
  }
  return kept;
}
