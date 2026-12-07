/**
 * Languages for the PDF's /Lang entries, from the document rather than the app's interface: the
 * w:lang of a run, of its paragraph style chain and of the document defaults (w:val for Latin
 * text, w:bidi for Arabic and Hebrew), and the script of the text where the document says nothing.
 */
import { TextDirection } from '@contract-core/pdf-library/fonts/truetype';
import type { DocxDocument } from '../document';
import { inlineLength, type Inline, type Paragraph, walkParagraphs } from '../model';
import { attr, child } from '../xml';

const ARABIC = /[\u{590}-\u{8ff}\u{fb1d}-\u{fdff}\u{fe70}-\u{feff}]/gu;
const LATIN = /[A-Za-z\u{c0}-\u{24f}]/gu;
const SAMPLE_CHARS = 200_000;
const LANG = /^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/;

/** Right to left when the text has more Arabic-script letters than Latin ones, left to right for the opposite, null for neither. */
export function dominantScript(text: string): TextDirection | null {
  const rtl = text.match(ARABIC)?.length ?? 0;
  const ltr = text.match(LATIN)?.length ?? 0;
  if (!rtl && !ltr) return null;
  return rtl >= ltr ? TextDirection.Rtl : TextDirection.Ltr;
}

const clean = (lang: string | null | undefined) => (lang && LANG.test(lang) ? lang : null);

interface LangProps {
  latin: string | null;
  bidi: string | null;
}

function langProps(rPr: Element | null | undefined): LangProps {
  const el = child(rPr, 'lang');
  return { latin: clean(attr(el, 'val')), bidi: clean(attr(el, 'bidi')) };
}

export class Languages {
  readonly #defaults: LangProps;
  readonly #styles = new Map<string, LangProps>();
  readonly #offsets = new WeakMap<Paragraph, { start: number; end: number; inline: Inline }[]>();
  /** The document's language, written to the catalog and the Document element. */
  readonly document: string;

  constructor(private readonly doc: DocxDocument) {
    const defaults = langProps(doc.styles.defaultRunProps);
    const style = this.#styleLang(doc.styles.paragraphStyleId(null));
    this.#defaults = {
      latin: style.latin ?? defaults.latin,
      bidi: style.bidi ?? defaults.bidi,
    };
    let sample = '';
    let paragraphs = 0;
    let rightToLeft = 0;
    for (const p of walkParagraphs(doc.body)) {
      let text = '';
      for (const i of p.inlines) if (i.kind === 'text') text += i.text;
      if (text.trim()) {
        paragraphs++;
        if (doc.styles.para(p.pPr).bidi) rightToLeft++;
      }
      sample += text;
      if (sample.length > SAMPLE_CHARS) break;
    }
    // A contract laid out right to left is Arabic even when Latin letters, such as English
    // placeholder keys, outnumber its Arabic ones.
    const script =
      rightToLeft * 2 > paragraphs
        ? TextDirection.Rtl
        : (dominantScript(sample) ?? TextDirection.Ltr);
    this.document = this.#forScript(script, this.#defaults);
  }

  #forScript(script: TextDirection, props: LangProps): string {
    if (script === TextDirection.Rtl) return props.bidi ?? this.#defaults.bidi ?? 'ar';
    return props.latin ?? this.#defaults.latin ?? 'en';
  }

  /** w:lang of a paragraph style and the styles it is based on, nearest first. */
  #styleLang(id: string | null): LangProps {
    if (!id) return { latin: null, bidi: null };
    const known = this.#styles.get(id);
    if (known) return known;
    const out: LangProps = { latin: null, bidi: null };
    const seen = new Set<string>();
    for (let s = this.doc.styles.styles.get(id); s && !seen.has(s.id); ) {
      seen.add(s.id);
      const own = langProps(s.rPr);
      out.latin ??= own.latin;
      out.bidi ??= own.bidi;
      s = s.basedOn ? this.doc.styles.styles.get(s.basedOn) : undefined;
    }
    this.#styles.set(id, out);
    return out;
  }

  #inlineAt(p: Paragraph, offset: number): Inline | null {
    let spans = this.#offsets.get(p);
    if (!spans) {
      spans = [];
      let at = 0;
      for (const inline of p.inlines) {
        const len = inlineLength(inline);
        spans.push({ start: at, end: at + len, inline });
        at += len;
      }
      this.#offsets.set(p, spans);
    }
    return spans.find(s => offset >= s.start && offset < s.end)?.inline ?? null;
  }

  /**
   * Language of text at a model offset of a paragraph, or null when the text has no letters (it
   * then reads in the language around it).
   */
  textLang(p: Paragraph, offset: number, text: string): string | null {
    const script = dominantScript(text);
    if (!script) return null;
    const own = langProps(this.#inlineAt(p, offset)?.rPr);
    const style = this.#styleLang(this.doc.styles.paragraphStyleId(p.pPr));
    return this.#forScript(script, {
      latin: own.latin ?? style.latin,
      bidi: own.bidi ?? style.bidi,
    });
  }
}

/** True when two BCP 47 tags name the same language (ar-SA and ar are the same for reading). */
export const sameLanguage = (a: string, b: string) =>
  a.split('-')[0].toLowerCase() === b.split('-')[0].toLowerCase();
