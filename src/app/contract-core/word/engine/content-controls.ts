import { dateFormat } from './intl-cache';
import { Wrap } from './model';
import { attr, child, kids, make, W14_NS, W_NS } from './xml';
import { ControlKind, ControlLock, ControlCalendar } from './content-controls.enum';

export { ControlKind, ControlLock, ControlCalendar };

export interface ControlOption {
  text: string;
  value: string;
}

/** What a content control holds, read from its w:sdtPr. */
export interface ControlInfo {
  kind: ControlKind;
  wrap: Wrap;
  title: string;
  checked: boolean;
  options: ControlOption[];
  /** w:lastValue of a list: the value of the item last picked. */
  value: string;
  /** ISO date (yyyy-mm-dd) of a date control, or null when none was picked. */
  date: string | null;
  dateFormat: string;
  tag: string;
  lock: ControlLock;
  /** A combo box (w:comboBox) takes typed text besides its items; a drop-down list does not. */
  combo: boolean;
  calendar: ControlCalendar;
  /** w:lid of a date control, such as en-GB or ar-SA. */
  lang: string;
  checkedSymbol: string;
  uncheckedSymbol: string;
  /** w:showingPlcHdr: the text shown is the placeholder, not a value. */
  showingPlaceholder: boolean;
  /** A text control that takes formatting (w:richText, or no type element); false for plain text (w:text). */
  rich: boolean;
}

/** The settings the control properties dialog changes. */
export interface ControlProps {
  title: string;
  tag: string;
  lock: ControlLock;
  placeholder: string;
  options: ControlOption[];
  combo: boolean;
  /** Value of the item shown when the control opens; '' keeps the placeholder. */
  defaultValue: string;
  dateFormat: string;
  calendar: ControlCalendar;
  lang: string;
  checkedSymbol: string;
  uncheckedSymbol: string;
}

export const CHECKED = '☒';
export const UNCHECKED = '☐';
/** Glyphs offered for check boxes; all are in Segoe UI Symbol / MS Gothic, which Word falls back to. */
export const CHECKED_SYMBOLS: readonly string[] = ['☒', '☑', '✓', '✔', '■', '●'];
export const UNCHECKED_SYMBOLS: readonly string[] = ['☐', '□', '○'];
export const DATE_FORMATS: readonly string[] = [
  'dd/MM/yyyy',
  'd/M/yyyy',
  'yyyy-MM-dd',
  'd MMMM yyyy',
  'dd MMM yyyy',
  'MMMM d, yyyy',
];

export const deletable = (lock: ControlLock) =>
  lock !== ControlLock.SdtLocked && lock !== ControlLock.SdtContentLocked;
export const editable = (lock: ControlLock) =>
  lock !== ControlLock.ContentLocked && lock !== ControlLock.SdtContentLocked;

export function lockOf(sdt: Element): ControlLock {
  const v = attr(child(child(sdt, 'sdtPr'), 'lock'), 'val');
  return v === ControlLock.SdtLocked ||
    v === ControlLock.ContentLocked ||
    v === ControlLock.SdtContentLocked
    ? v
    : ControlLock.Unlocked;
}

/** Every content control a run sits in, innermost first. */
export function controlWraps(wrap: Wrap | null): Wrap[] {
  const out: Wrap[] = [];
  for (let w = wrap; w; w = w.parent)
    if (w.el.localName === 'sdt' && w.el.namespaceURI === W_NS) out.push(w);
  return out;
}

/** Text typed right after a content-locked control lands outside it, as in Word. */
export function outsideLockedControl(wrap: Wrap | null): Wrap | null {
  const locked = controlWraps(wrap)
    .reverse()
    .find(w => !editable(lockOf(w.el)));
  return locked ? locked.parent : wrap;
}
/** Word's own default; the picked date is written with it into the control's text. */
export const DEFAULT_DATE_FORMAT = 'dd/MM/yyyy';

/** The innermost content control a run sits in. */
export function controlWrap(wrap: Wrap | null): Wrap | null {
  for (let w = wrap; w; w = w.parent)
    if (w.el.localName === 'sdt' && w.el.namespaceURI === W_NS) return w;
  return null;
}

export function controlKind(wrap: Wrap | null): ControlKind | null {
  const w = controlWrap(wrap);
  return w ? kindOf(child(w.el, 'sdtPr')) : null;
}

function kindOf(pr: Element | null): ControlKind {
  for (const c of kids(pr)) {
    if (c.localName === 'checkbox' && c.namespaceURI === W14_NS) return ControlKind.Checkbox;
    if (c.namespaceURI !== W_NS) continue;
    if (c.localName === 'dropDownList' || c.localName === 'comboBox') return ControlKind.Dropdown;
    if (c.localName === 'date') return ControlKind.Date;
    if (c.localName === 'picture') return ControlKind.Picture;
  }
  return ControlKind.Text;
}

export function readControl(wrap: Wrap): ControlInfo {
  const pr = child(wrap.el, 'sdtPr');
  const kind = kindOf(pr);
  const box = kids(pr).find(c => c.localName === 'checkbox' && c.namespaceURI === W14_NS);
  const checked = kids(box ?? null).find(c => c.localName === 'checked');
  const list = child(pr, 'dropDownList') ?? child(pr, 'comboBox');
  const date = child(pr, 'date');
  const calendar = attr(child(date, 'calendar'), 'val');
  const state = (name: string, fallback: string) => {
    const hex = kids(box ?? null)
      .find(c => c.localName === name)
      ?.getAttributeNS(W14_NS, 'val');
    const code = hex ? parseInt(hex, 16) : NaN;
    return Number.isFinite(code) && code > 31 ? String.fromCodePoint(code) : fallback;
  };
  return {
    kind,
    wrap,
    title: attr(child(pr, 'alias'), 'val') ?? '',
    tag: attr(child(pr, 'tag'), 'val') ?? '',
    lock: lockOf(wrap.el),
    combo: !!child(pr, 'comboBox'),
    calendar:
      calendar === ControlCalendar.Hijri || calendar === 'saudi'
        ? ControlCalendar.Hijri
        : ControlCalendar.Gregorian,
    lang: attr(child(date, 'lid'), 'val') ?? 'en-GB',
    checkedSymbol: state('checkedState', CHECKED),
    uncheckedSymbol: state('uncheckedState', UNCHECKED),
    showingPlaceholder: !!child(pr, 'showingPlcHdr'),
    rich: !child(pr, 'text'),
    checked:
      checked?.getAttributeNS(W14_NS, 'val') === '1' ||
      checked?.getAttributeNS(W14_NS, 'val') === 'true',
    options: kids(list)
      .filter(c => c.localName === 'listItem')
      .map(c => ({
        text: attr(c, 'displayText') ?? attr(c, 'value') ?? '',
        value: attr(c, 'value') ?? attr(c, 'displayText') ?? '',
      })),
    value: attr(list, 'lastValue') ?? '',
    date: attr(date, 'fullDate')?.slice(0, 10) ?? null,
    dateFormat: attr(child(date, 'dateFormat'), 'val') ?? DEFAULT_DATE_FORMAT,
  };
}

let nextControlId = Math.floor(Math.random() * 1e8);

/** A fresh w:id for a content control. */
export const newControlId = () => String(++nextControlId);

function w14(name: string, val?: string): Element {
  const el = make('x').ownerDocument.createElementNS(W14_NS, 'w14:' + name);
  if (val !== undefined) el.setAttributeNS(W14_NS, 'w14:val', val);
  return el;
}

/** A new content control wrapper with an empty w:sdtContent, as the serializer expects. */
export function newControlWrap(
  kind: Exclude<ControlKind, 'text' | 'picture'>,
  title: string,
  options: ControlOption[] = []
): Wrap {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  if (title) pr.appendChild(make('alias', { val: title }));
  pr.appendChild(make('id', { val: String(++nextControlId) }));
  if (kind === ControlKind.Checkbox) {
    const box = w14('checkbox');
    box.appendChild(w14('checked', '0'));
    const on = w14('checkedState');
    on.setAttributeNS(W14_NS, 'w14:val', '2612');
    on.setAttributeNS(W14_NS, 'w14:font', 'MS Gothic');
    const off = w14('uncheckedState');
    off.setAttributeNS(W14_NS, 'w14:val', '2610');
    off.setAttributeNS(W14_NS, 'w14:font', 'MS Gothic');
    box.append(on, off);
    pr.appendChild(box);
  } else if (kind === ControlKind.Dropdown) {
    const list = make('dropDownList');
    for (const o of options)
      list.appendChild(make('listItem', { displayText: o.text, value: o.value }));
    pr.appendChild(list);
  } else {
    const date = make('date');
    date.appendChild(make('dateFormat', { val: DEFAULT_DATE_FORMAT }));
    date.appendChild(make('lid', { val: 'en-GB' }));
    date.appendChild(make('storeMappedDataAs', { val: 'dateTime' }));
    date.appendChild(make('calendar', { val: 'gregorian' }));
    pr.appendChild(date);
  }
  sdt.append(pr, make('sdtContent'));
  return { el: sdt, parent: null };
}

/** A copy of the wrapper with its stored value changed; property elements are never edited in place. */
export function withControlValue(
  wrap: Wrap,
  change: { checked?: boolean; value?: string; date?: string }
): Wrap {
  const el = wrap.el.cloneNode(true) as Element;
  const pr = child(el, 'sdtPr');
  if (change.checked !== undefined) {
    const box = kids(pr).find(c => c.localName === 'checkbox' && c.namespaceURI === W14_NS);
    let checked = kids(box ?? null).find(c => c.localName === 'checked');
    if (box && !checked) box.insertBefore((checked = w14('checked')), box.firstChild);
    checked?.setAttributeNS(W14_NS, 'w14:val', change.checked ? '1' : '0');
  }
  if (change.value !== undefined) {
    const list = child(pr, 'dropDownList') ?? child(pr, 'comboBox');
    list?.setAttributeNS(W_NS, 'w:lastValue', change.value);
  }
  if (change.date !== undefined)
    child(pr, 'date')?.setAttributeNS(W_NS, 'w:fullDate', `${change.date}T00:00:00Z`);
  // Showing the value replaces the "click here" prompt text.
  const showing = child(pr, 'showingPlcHdr');
  if (showing) pr!.removeChild(showing);
  return { el, parent: wrap.parent };
}

/** w:sdtPr children in schema order (CT_SdtPr); the type element and extensions follow them. */
const PR_ORDER = [
  'rPr',
  'alias',
  'tag',
  'id',
  'lock',
  'placeholder',
  'temporary',
  'showingPlcHdr',
  'dataBinding',
  'label',
  'tabIndex',
];

function setPr(pr: Element, name: string, val: string | null) {
  const old = child(pr, name);
  if (old) pr.removeChild(old);
  if (val === null) return;
  const at = PR_ORDER.indexOf(name);
  const next = kids(pr).find(
    c =>
      c.namespaceURI !== W_NS ||
      PR_ORDER.indexOf(c.localName) < 0 ||
      PR_ORDER.indexOf(c.localName) > at
  );
  pr.insertBefore(make(name, { val }), next ?? null);
}

function setChild(parent: Element, name: string, order: readonly string[], val: string) {
  let el = child(parent, name);
  if (!el) {
    el = make(name);
    const at = order.indexOf(name);
    const next = kids(parent).find(c => order.indexOf(c.localName) > at);
    parent.insertBefore(el, next ?? null);
  }
  el.setAttributeNS(W_NS, 'w:val', val);
}

const DATE_ORDER = ['dateFormat', 'lid', 'storeMappedDataAs', 'calendar'];
const hex = (s: string) => (s.codePointAt(0) ?? 0x2610).toString(16).toUpperCase().padStart(4, '0');

/** A copy of the wrapper with the dialog's settings written into its w:sdtPr. */
export function withControlProps(wrap: Wrap, props: ControlProps, showPlaceholder: boolean): Wrap {
  const el = wrap.el.cloneNode(true) as Element;
  const pr = child(el, 'sdtPr') ?? el.insertBefore(make('sdtPr'), el.firstChild);
  const kind = kindOf(pr);
  setPr(pr, 'alias', props.title.trim() || null);
  setPr(pr, 'tag', props.tag.trim() || null);
  setPr(pr, 'lock', props.lock === ControlLock.Unlocked ? null : props.lock);
  const showing = child(pr, 'showingPlcHdr');
  if (showing) pr.removeChild(showing);
  if (showPlaceholder) {
    const next = kids(pr).find(
      c =>
        c.namespaceURI !== W_NS ||
        PR_ORDER.indexOf(c.localName) < 0 ||
        PR_ORDER.indexOf(c.localName) > PR_ORDER.indexOf('showingPlcHdr')
    );
    pr.insertBefore(make('showingPlcHdr'), next ?? null);
  }
  if (kind === ControlKind.Dropdown) {
    const old = child(pr, 'dropDownList') ?? child(pr, 'comboBox');
    const list = make(props.combo ? 'comboBox' : 'dropDownList');
    if (props.defaultValue && props.options.some(o => o.value === props.defaultValue))
      list.setAttributeNS(W_NS, 'w:lastValue', props.defaultValue);
    for (const o of props.options)
      list.appendChild(make('listItem', { displayText: o.text, value: o.value }));
    if (old) pr.replaceChild(list, old);
    else pr.appendChild(list);
  } else if (kind === ControlKind.Date) {
    const date = child(pr, 'date')!;
    setChild(date, 'dateFormat', DATE_ORDER, props.dateFormat || DEFAULT_DATE_FORMAT);
    setChild(date, 'lid', DATE_ORDER, props.lang || 'en-GB');
    setChild(date, 'calendar', DATE_ORDER, props.calendar);
  } else if (kind === ControlKind.Checkbox) {
    const box = kids(pr).find(c => c.localName === 'checkbox' && c.namespaceURI === W14_NS)!;
    for (const [name, symbol] of [
      ['checkedState', props.checkedSymbol],
      ['uncheckedState', props.uncheckedSymbol],
    ] as const) {
      let state = kids(box).find(c => c.localName === name);
      if (!state) box.appendChild((state = w14(name)));
      state.setAttributeNS(W14_NS, 'w14:val', hex(symbol));
      state.setAttributeNS(W14_NS, 'w14:font', 'Segoe UI Symbol');
    }
  }
  return { el, parent: wrap.parent };
}

/** The text a control shows for its value, in its own format, calendar and language. */
export function controlText(c: ControlInfo): string | null {
  if (c.kind === ControlKind.Checkbox) return c.checked ? c.checkedSymbol : c.uncheckedSymbol;
  if (c.kind === ControlKind.Dropdown)
    return c.options.find(o => o.value === c.value)?.text ?? null;
  if (c.kind === ControlKind.Date)
    return c.date
      ? formatDate(
          c.date,
          c.dateFormat,
          c.lang.toLowerCase().startsWith('ar') ? 'ar' : 'en',
          c.calendar
        )
      : null;
  return null;
}

/** A date in the control's format; supports Word's d, dd, M, MM, MMM, MMMM, yy and yyyy. Hijri dates use Umm al-Qura. */
export function formatDate(
  iso: string,
  format: string,
  locale = 'en',
  calendar: ControlCalendar = ControlCalendar.Gregorian
): string {
  let [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const when = new Date(Date.UTC(y, m - 1, d));
  const cal = calendar === ControlCalendar.Hijri ? '-u-ca-islamic-umalqura' : '';
  if (calendar === ControlCalendar.Hijri) {
    const parts = dateFormat(`en${cal}-nu-latn`, {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      timeZone: 'UTC',
    }).formatToParts(when);
    const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
    [y, m, d] = [part('year'), part('month'), part('day')];
  }
  const month = (style: 'short' | 'long') =>
    dateFormat(`${locale}${cal}`, { month: style, timeZone: 'UTC' }).format(when);
  return format.replace(/yyyy|yy|MMMM|MMM|MM|M|dd|d/g, tok => {
    switch (tok) {
      case 'yyyy':
        return String(y);
      case 'yy':
        return String(y).slice(-2);
      case 'MMMM':
        return month('long');
      case 'MMM':
        return month('short');
      case 'MM':
        return String(m).padStart(2, '0');
      case 'M':
        return String(m);
      case 'dd':
        return String(d).padStart(2, '0');
      default:
        return String(d);
    }
  });
}
