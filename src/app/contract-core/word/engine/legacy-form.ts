/**
 * Legacy form fields (17.16.17): FORMTEXT, FORMCHECKBOX and FORMDROPDOWN complex fields whose
 * w:fldChar begin carries a w:ffData. The result is plain text, so the text, a check mark and the
 * chosen list entry draw and print without any extra layout; the options live in w:ffData.
 */
import type { Editor } from './editor';
import type { Inline, Paragraph, TextInline } from './model';
import { inlineLength } from './model';
import { XML_NS, attr, child, childrenNamed, make, numAttr } from './xml';

export type LegacyKind = 'text' | 'check' | 'drop';

export interface LegacyFormSpec {
  kind: LegacyKind;
  name: string;
  /** FORMTEXT: the default text; an empty one shows blank space. */
  text: string;
  /** FORMTEXT: the longest text, 0 for no limit. */
  maxLength: number;
  /** FORMCHECKBOX: whether the box starts checked. */
  checked: boolean;
  /** FORMDROPDOWN: the entries and the index of the one showing. */
  entries: string[];
  selected: number;
}

export interface LegacyField extends LegacyFormSpec {
  para: Paragraph;
  /** Indexes of the begin, separate and end markers among the paragraph's inlines. */
  begin: number;
  sep: number;
  end: number;
  /** Offsets of the result text in the paragraph. */
  from: number;
  to: number;
}

export const CHECKED = '☒';
export const UNCHECKED = '☐';
const BLANK = '     ';
const CODES: Record<LegacyKind, string> = { text: 'FORMTEXT', check: 'FORMCHECKBOX', drop: 'FORMDROPDOWN' };

const flag = (name: string, on: boolean) => make(name, { val: on ? '1' : '0' });

function formData(spec: LegacyFormSpec): Element {
  const ff = make('ffData');
  ff.appendChild(make('name', { val: spec.name }));
  ff.appendChild(make('enabled'));
  ff.appendChild(flag('calcOnExit', false));
  if (spec.kind === 'text') {
    const input = make('textInput');
    if (spec.text) input.appendChild(make('default', { val: spec.text }));
    if (spec.maxLength > 0) input.appendChild(make('maxLength', { val: String(spec.maxLength) }));
    ff.appendChild(input);
  } else if (spec.kind === 'check') {
    const box = make('checkBox');
    box.appendChild(make('sizeAuto'));
    box.appendChild(flag('default', spec.checked));
    box.appendChild(flag('checked', spec.checked));
    ff.appendChild(box);
  } else {
    const list = make('ddList');
    list.appendChild(make('result', { val: String(spec.selected) }));
    list.appendChild(make('default', { val: String(spec.selected) }));
    for (const e of spec.entries) list.appendChild(make('listEntry', { val: e }));
    ff.appendChild(list);
  }
  return ff;
}

/** The text a form field shows for its options. */
export function resultOf(spec: LegacyFormSpec): string {
  if (spec.kind === 'check') return spec.checked ? CHECKED : UNCHECKED;
  if (spec.kind === 'drop') return spec.entries[spec.selected] ?? BLANK;
  return spec.text || BLANK;
}

/** Inserts a form field at the caret as one undo step. */
export function insertLegacyField(ed: Editor, spec: LegacyFormSpec): void {
  const shown = resultOf(spec);
  ed.insertInlines(rPr => {
    const marker = (inner: Element): Inline => {
      const r = make('r');
      if (rPr) r.appendChild(rPr.cloneNode(true));
      r.appendChild(inner);
      return { kind: 'hidden', el: r, rPr, wrap: null };
    };
    const begin = make('fldChar', { fldCharType: 'begin' });
    begin.appendChild(formData(spec));
    const instr = make('instrText');
    instr.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    instr.textContent = ` ${CODES[spec.kind]} `;
    return [
      marker(begin),
      marker(instr),
      marker(make('fldChar', { fldCharType: 'separate' })),
      { kind: 'text', text: shown, rPr, wrap: null },
      marker(make('fldChar', { fldCharType: 'end' })),
    ];
  }, shown.length);
}

function chartype(i: Inline): string | null {
  return i.kind === 'hidden' ? attr(child(i.el, 'fldChar'), 'fldCharType') : null;
}

function readSpec(ff: Element, code: string, shown: string): LegacyFormSpec {
  const kind: LegacyKind = /FORMCHECKBOX/i.test(code) ? 'check' : /FORMDROPDOWN/i.test(code) ? 'drop' : 'text';
  const input = child(ff, 'textInput');
  const box = child(ff, 'checkBox');
  const list = child(ff, 'ddList');
  const checkedEl = child(box, 'checked') ?? child(box, 'default');
  return {
    kind,
    name: attr(child(ff, 'name'), 'val') ?? '',
    text: kind === 'text' ? (shown === BLANK ? '' : shown) : (attr(child(input, 'default'), 'val') ?? ''),
    maxLength: numAttr(child(input, 'maxLength'), 'val') ?? 0,
    checked: !!checkedEl && attr(checkedEl, 'val') !== '0' && attr(checkedEl, 'val') !== 'false',
    entries: childrenNamed(list, 'listEntry').map(e => attr(e, 'val') ?? ''),
    selected: numAttr(child(list, 'result'), 'val') ?? 0,
  };
}

/** The form field around the caret, or null. A selection is taken as its start. */
export function legacyFieldAt(ed: Editor): LegacyField | null {
  const pos = ed.ordered()[0];
  const para = ed.para(pos.pid);
  let off = 0;
  let begin = -1;
  let sep = -1;
  let from = 0;
  let code = '';
  let depth = 0;
  for (let i = 0; i < para.inlines.length; i++) {
    const inl = para.inlines[i];
    const type = chartype(inl);
    if (type === 'begin') {
      depth++;
      if (depth === 1) (begin = i, (sep = -1), (code = ''));
    } else if (type === 'separate' && depth === 1) {
      sep = i;
      from = off;
    } else if (type === 'end') {
      if (depth === 1 && begin >= 0 && sep >= 0 && off >= pos.off && from <= pos.off) {
        const ff = child(child((para.inlines[begin] as Extract<Inline, { kind: 'hidden' }>).el, 'fldChar'), 'ffData');
        if (ff) {
          const shown = para.inlines
            .slice(sep + 1, i)
            .map(x => (x.kind === 'text' ? x.text : ''))
            .join('');
          return { ...readSpec(ff, code, shown), para, begin, sep, end: i, from, to: off };
        }
      }
      depth = Math.max(0, depth - 1);
      if (!depth) begin = -1;
    } else if (inl.kind === 'hidden' && depth === 1 && sep < 0) {
      code += child(inl.el, 'instrText')?.textContent ?? '';
    }
    off += inlineLength(inl);
  }
  return null;
}

/** Rewrites the options and the result of a form field as one undo step; the kind stays. */
export function updateLegacyField(ed: Editor, field: LegacyField, spec: LegacyFormSpec): void {
  const next = { ...spec, kind: field.kind };
  const shown = resultOf(next);
  ed.editInlines(field.para, () => {
    const marker = field.para.inlines[field.begin];
    if (marker.kind !== 'hidden') return;
    const fc = child(marker.el, 'fldChar');
    const old = child(fc, 'ffData');
    const ff = formData(next);
    if (old) old.replaceWith(ff);
    else fc?.appendChild(ff);
    const first = field.para.inlines.slice(field.sep + 1, field.end).find((x): x is TextInline => x.kind === 'text');
    const text: TextInline = { kind: 'text', text: shown, rPr: first?.rPr ?? null, wrap: first?.wrap ?? null };
    field.para.inlines.splice(field.sep + 1, field.end - field.sep - 1, text);
  });
  ed.setSelection({ pid: field.para.id, off: field.from + shown.length });
}

/** Flips a check box form field. */
export function toggleLegacyCheck(ed: Editor, field: LegacyField): void {
  if (field.kind === 'check') updateLegacyField(ed, field, { ...field, checked: !field.checked });
}

/** The longest text a text form field takes, when it has a limit. */
export function clampLegacyText(spec: LegacyFormSpec): string {
  return spec.maxLength > 0 ? spec.text.slice(0, spec.maxLength) : spec.text;
}
