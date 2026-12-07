import { Wrap } from './model';
import { parseAmount, TafqeetLang } from './tafqeet';
import { attr, child, make, W_NS } from './xml';

/**
 * An amount in words linked to its source, kept as a run-level content control whose w:tag says
 * where the number comes from: a bookmark around the figure, or a template variable. Update
 * fields (F9) writes the words again from the source.
 */
export interface AmountLink {
  lang: TafqeetLang;
  /** Bookmark around the figure in the document. */
  ref?: string;
  /** Template variable (placeholder key) holding the amount. */
  variable?: string;
}

const PREFIX = 'wce-amount:';

export function amountTag(link: AmountLink): string {
  return (
    PREFIX +
    JSON.stringify({
      lang: link.lang,
      ...(link.ref ? { ref: link.ref } : {}),
      ...(link.variable ? { var: link.variable } : {}),
    })
  );
}

const amountTags = new Map<string, AmountLink | null>();

export function parseAmountTag(tag: string | null): AmountLink | null {
  if (!tag?.startsWith(PREFIX)) return null;
  if (amountTags.has(tag)) {
    const known = amountTags.get(tag)!;
    return known && { ...known };
  }
  const link = readAmountTag(tag);
  if (amountTags.size >= 512) amountTags.clear();
  amountTags.set(tag, link);
  return link && { ...link };
}

function readAmountTag(tag: string): AmountLink | null {
  try {
    const o = JSON.parse(tag.slice(PREFIX.length)) as Record<string, unknown>;
    const lang = o['lang'] === TafqeetLang.En ? TafqeetLang.En : TafqeetLang.Ar;
    const ref = typeof o['ref'] === 'string' ? o['ref'] : undefined;
    const variable = typeof o['var'] === 'string' ? o['var'] : undefined;
    return ref || variable ? { lang, ref, variable } : null;
  } catch {
    return null;
  }
}

/** The linked amount control a run sits in, with its link. */
export function amountOf(wrap: Wrap | null): { wrap: Wrap; link: AmountLink } | null {
  for (let w = wrap; w; w = w.parent) {
    if (w.el.localName !== 'sdt' || w.el.namespaceURI !== W_NS) continue;
    const link = parseAmountTag(attr(child(child(w.el, 'sdtPr'), 'tag'), 'val'));
    if (link) return { wrap: w, link };
  }
  return null;
}

let nextId = Math.floor(Math.random() * 1e8) + 2e8;

/** A run-level w:sdt (alias, tag, id, then an empty w:sdtContent) for linked words. */
export function amountWrap(link: AmountLink, alias: string, parent: Wrap | null): Wrap {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  pr.append(
    make('alias', { val: alias }),
    make('tag', { val: amountTag(link) }),
    make('id', { val: String(++nextId) })
  );
  sdt.append(pr, make('sdtContent'));
  return { el: sdt, parent };
}

const FIGURE = /[0-9٠-٩][0-9٠-٩,٬ ]*(?:[.٫][0-9٠-٩]+)?/g;

/** The figure in `text` that covers or touches offset `at`, as a range and value. */
export function figureAt(
  text: string,
  at: number
): { start: number; end: number; value: number } | null {
  for (const m of text.matchAll(FIGURE)) {
    const raw = m[0].replace(/[ ]+$/, '');
    const start = m.index;
    const end = start + raw.length;
    if (at >= start && at <= end) {
      const value = parseAmount(raw);
      return value === null ? null : { start, end, value };
    }
  }
  return null;
}
