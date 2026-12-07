/** Word's built-in paragraph styles (headings, title, list paragraph and the References tab styles), added the first time a document uses them. */
import { StyleSheet } from './styles';
import { make } from './xml';
import { findStyle } from './style-defs';

/** Built-in heading, title and list paragraph styles, added the first time they are used. */
export function ensureBuiltin(doc: Document, sheet: StyleSheet, id: string): string {
  const root = doc.documentElement;
  if (findStyle(root, id)) return id;
  if (Object.hasOwn(REFERENCE_STYLES, id)) return ensureReferenceStyle(root, sheet, id);
  const heading = /^Heading([1-9])$/.exec(id);
  const name = heading
    ? `heading ${heading[1]}`
    : id === 'Title'
      ? 'Title'
      : id === 'ListParagraph'
        ? 'List Paragraph'
        : null;
  if (!name) return id;
  const byName = [...sheet.styles.values()].find(s => s.name.toLowerCase() === name.toLowerCase());
  if (byName) return byName.id;
  const normal = sheet.paragraphStyleId(null);
  const el = make('style', { type: 'paragraph', styleId: id });
  el.appendChild(make('name', { val: name }));
  if (normal) el.appendChild(make('basedOn', { val: normal }));
  if (normal) el.appendChild(make('next', { val: normal }));
  el.appendChild(make('uiPriority', { val: heading ? '9' : id === 'Title' ? '10' : '34' }));
  el.appendChild(make('qFormat'));
  const pPr = make('pPr');
  const rPr = make('rPr');
  const level = heading ? +heading[1] : 0;
  if (heading) {
    pPr.appendChild(make('keepNext'));
    pPr.appendChild(make('keepLines'));
    pPr.appendChild(make('spacing', { before: level === 1 ? '240' : '120', after: '60' }));
    pPr.appendChild(make('outlineLvl', { val: String(level - 1) }));
    for (const n of level <= 4 ? ['b', 'bCs'] : ['i', 'iCs']) rPr.appendChild(make(n));
    const half = String([32, 28, 26, 24][level - 1] ?? 22);
    rPr.appendChild(make('sz', { val: half }));
    rPr.appendChild(make('szCs', { val: half }));
  } else if (id === 'Title') {
    pPr.appendChild(make('spacing', { after: '120' }));
    pPr.appendChild(make('contextualSpacing'));
    rPr.appendChild(make('sz', { val: '56' }));
    rPr.appendChild(make('szCs', { val: '56' }));
  } else {
    pPr.appendChild(make('ind', { left: '720' }));
    pPr.appendChild(make('contextualSpacing'));
  }
  el.appendChild(pPr);
  if (rPr.children.length) el.appendChild(rPr);
  root.appendChild(el);
  return id;
}

/** Word's built-in styles of the References tab: name, priority and the formatting Word gives them. */
export const REFERENCE_STYLES: Record<
  string,
  {
    name: string;
    priority: string;
    pPr: [string, Record<string, string>][];
    rPr: [string, Record<string, string>][];
  }
> = {
  Caption: {
    name: 'caption',
    priority: '35',
    pPr: [['spacing', { after: '200', line: '240', lineRule: 'auto' }]],
    rPr: [
      ['i', {}],
      ['iCs', {}],
      ['color', { val: '44546A' }],
      ['sz', { val: '18' }],
      ['szCs', { val: '18' }],
    ],
  },
  TableofFigures: {
    name: 'table of figures',
    priority: '99',
    pPr: [['spacing', { after: '0' }]],
    rPr: [],
  },
  IndexHeading: {
    name: 'index heading',
    priority: '99',
    pPr: [['keepNext', {}]],
    rPr: [
      ['b', {}],
      ['bCs', {}],
    ],
  },
  Index1: {
    name: 'index 1',
    priority: '99',
    pPr: [
      ['spacing', { after: '0' }],
      ['ind', { left: '240', hanging: '240' }],
    ],
    rPr: [],
  },
  Index2: {
    name: 'index 2',
    priority: '99',
    pPr: [
      ['spacing', { after: '0' }],
      ['ind', { left: '480', hanging: '240' }],
    ],
    rPr: [],
  },
  Bibliography: {
    name: 'Bibliography',
    priority: '37',
    pPr: [['ind', { left: '720', hanging: '720' }]],
    rPr: [],
  },
};

export function ensureReferenceStyle(root: Element, sheet: StyleSheet, id: string): string {
  const spec = REFERENCE_STYLES[id];
  const byName = [...sheet.styles.values()].find(
    s => s.name.toLowerCase() === spec.name.toLowerCase()
  );
  if (byName) return byName.id;
  const normal = sheet.paragraphStyleId(null);
  const el = make('style', { type: 'paragraph', styleId: id });
  el.appendChild(make('name', { val: spec.name }));
  if (normal) el.appendChild(make('basedOn', { val: normal }));
  if (normal) el.appendChild(make('next', { val: normal }));
  el.appendChild(make('uiPriority', { val: spec.priority }));
  el.appendChild(make('unhideWhenUsed'));
  if (id === 'Caption') el.appendChild(make('qFormat'));
  if (spec.pPr.length) {
    const pPr = make('pPr');
    for (const [n, a] of spec.pPr) pPr.appendChild(make(n, a));
    el.appendChild(pPr);
  }
  if (spec.rPr.length) {
    const rPr = make('rPr');
    for (const [n, a] of spec.rPr) rPr.appendChild(make(n, a));
    el.appendChild(rPr);
  }
  root.appendChild(el);
  return id;
}
