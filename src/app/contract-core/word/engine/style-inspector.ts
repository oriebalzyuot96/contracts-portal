/**
 * Style inspector: the paragraph style and character style at the caret with the styles they are
 * based on and what each sets, and the direct formatting on top. Properties are shown as the
 * element and its attributes, as the file stores them.
 */
import type { Editor } from './editor';
import { directFormatting } from './style-edit';
import type { StyleDef } from './styles.types';
import { attr, child, kids } from './xml';

export interface InspectedStyle {
  id: string;
  name: string;
  /** What the style sets, one entry per property. */
  props: string[];
}

export interface Inspection {
  /** The paragraph style first, then each style it is based on. */
  paragraph: InspectedStyle[];
  /** The character style of the text at the caret, then the styles it is based on; empty without one. */
  character: InspectedStyle[];
  /** Formatting set directly on the paragraph and on the text. */
  direct: { para: string[]; run: string[] };
}

const MAX_DEPTH = 12;

function propText(el: Element): string {
  const attrs = Array.from(el.attributes)
    .filter(a => a.localName !== 'rsid' && !a.name.startsWith('xmlns'))
    .map(a => `${a.localName}=${a.value}`);
  return attrs.length ? `${el.localName} ${attrs.join(' ')}` : el.localName;
}

const propsOf = (def: StyleDef): string[] => [...kids(def.pPr), ...kids(def.rPr)].map(propText);

function chain(styles: ReadonlyMap<string, StyleDef>, start: string | null): InspectedStyle[] {
  const out: InspectedStyle[] = [];
  const seen = new Set<string>();
  for (let id = start; id && !seen.has(id) && out.length < MAX_DEPTH; ) {
    seen.add(id);
    const def = styles.get(id);
    if (!def) break;
    out.push({ id: def.id, name: def.name || def.id, props: propsOf(def) });
    id = def.basedOn;
  }
  return out;
}

const label = ([name, value]: [string, string]) => (value ? `${name} = ${value}` : name);

export function inspectStyles(ed: Editor): Inspection {
  const styles = ed.doc.styles;
  const para = ed.currentPara();
  const paragraphId = styles.paragraphStyleId(para.pPr) ?? 'Normal';
  const at = ed.formatAt();
  const direct = directFormatting(ed);
  return {
    paragraph: chain(styles.styles, paragraphId),
    character: chain(styles.styles, attr(child(at.rPr, 'rStyle'), 'val')),
    direct: { para: direct.para.map(label), run: direct.run.map(label) },
  };
}
