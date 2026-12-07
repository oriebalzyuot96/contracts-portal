/**
 * Citations and bibliography (Word's References > Citations & Bibliography). Sources live in the
 * standard bibliography Custom XML part (b:Sources, ECMA-376 Part 1, 22.6), which Word reads and
 * keeps; citations are CITATION fields with the source tag and the bibliography a BIBLIOGRAPHY field.
 */
import { strongDirection } from './direction';
import { DocxPackage } from './package';
import { Paragraph } from './model';
import { make, parseXml, withProp } from './xml';
import { styledParagraph, switchArg, textInline } from './references';
import { SourceKind, CitationStyle } from './bibliography.enum';

export { SourceKind, CitationStyle };

export const B_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/bibliography';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DS = 'http://schemas.openxmlformats.org/officeDocument/2006/customXml';

export const SOURCE_KINDS: readonly SourceKind[] = [
  SourceKind.Book,
  SourceKind.Law,
  SourceKind.Article,
  SourceKind.Website,
  SourceKind.Report,
];

export interface Source {
  tag: string;
  kind: SourceKind;
  /** People as "Last, First" separated by semicolons; a name without a comma is kept whole. */
  author: string;
  title: string;
  year: string;
  publisher: string;
  city: string;
  url: string;
  /** Journal or periodical of an article. */
  journal: string;
  /** Number of a law, decree or report (b:StandardNumber). */
  number: string;
  lang: 'ar' | 'en';
  guid: string;
}

const SOURCE_TYPE: Record<SourceKind, string> = {
  book: 'Book',
  law: 'Misc',
  article: 'JournalArticle',
  website: 'InternetSite',
  report: 'Report',
};
const KIND_OF: Record<string, SourceKind> = {
  Book: SourceKind.Book,
  BookSection: SourceKind.Book,
  Misc: SourceKind.Law,
  Case: SourceKind.Law,
  JournalArticle: SourceKind.Article,
  ArticleInAPeriodical: SourceKind.Article,
  InternetSite: SourceKind.Website,
  DocumentFromInternetSite: SourceKind.Website,
  Report: SourceKind.Report,
};
const LCID = { ar: '1025', en: '1033' };
const STYLE_XSL: Record<CitationStyle, string> = {
  [CitationStyle.Apa]: '\\APASixthEditionOfficeOnline.xsl',
  [CitationStyle.Arabic]: '\\APASixthEditionOfficeOnline.xsl',
  [CitationStyle.Mla]: '\\MLASeventhEditionOfficeOnline.xsl',
  [CitationStyle.Chicago]: '\\Chicago.xsl',
};

export function newSource(kind: SourceKind = SourceKind.Book, lang: 'ar' | 'en' = 'ar'): Source {
  return {
    tag: '',
    kind,
    author: '',
    title: '',
    year: '',
    publisher: '',
    city: '',
    url: '',
    journal: '',
    number: '',
    lang,
    guid: `{${crypto.randomUUID().toUpperCase()}}`,
  };
}

/**
 * Word's Add New Placeholder: a source cited before its details are known. It has a tag and nothing
 * else, shows as its tag, and stays out of the bibliography until it gets a title or an author.
 */
export const isPlaceholder = (s: Source) => !s.author.trim() && !s.title.trim();

/** The next free Placeholder1, Placeholder2... tag. */
export function placeholderTag(taken: Iterable<string>): string {
  const used = new Set([...taken].map(t => t.toLowerCase()));
  let n = 1;
  while (used.has(`placeholder${n}`)) n++;
  return `Placeholder${n}`;
}

/** Word's tag: three letters of the first author's last name and the year's last two digits, made unique. */
export function sourceTag(s: Source, taken: Iterable<string>): string {
  const used = new Set([...taken].map(t => t.toLowerCase()));
  const name =
    (people(s.author)[0]?.last ?? s.title).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3) || 'Src';
  const base = name + (s.year.replace(/\D/g, '').slice(-2) || '');
  let tag = base;
  for (let n = 1; used.has(tag.toLowerCase()); n++) tag = base + n;
  return tag;
}

interface Person {
  last: string;
  first: string;
}

export function people(author: string): Person[] {
  return author
    .split(';')
    .map(a => a.trim())
    .filter(Boolean)
    .map(a => {
      const i = a.search(/[,،]/);
      return i < 0
        ? { last: a, first: '' }
        : { last: a.slice(0, i).trim(), first: a.slice(i + 1).trim() };
    });
}

// ---- the Custom XML part ----

const text = (el: Element, name: string) => {
  for (const c of Array.from(el.children)) if (c.localName === name) return c.textContent ?? '';
  return '';
};

function readAuthor(src: Element): string {
  const role = Array.from(src.getElementsByTagNameNS(B_NS, 'Author')).find(
    a => a.parentElement?.localName === 'Author'
  );
  if (!role) return '';
  const corp = role.getElementsByTagNameNS(B_NS, 'Corporate')[0];
  if (corp) return corp.textContent ?? '';
  return Array.from(role.getElementsByTagNameNS(B_NS, 'Person'))
    .map(p => {
      const last = text(p, 'Last');
      const first = [text(p, 'First'), text(p, 'Middle')].filter(Boolean).join(' ');
      return first ? `${last}${strongDirection(last) === 'rtl' ? '، ' : ', '}${first}` : last;
    })
    .join('; ');
}

/** A style name this editor does not write (IEEE, Harvard...) reads as APA. */
function styleOf(name: string | null): CitationStyle {
  const known = Object.values(CitationStyle).find(v => v.toLowerCase() === name?.toLowerCase());
  return known ?? CitationStyle.Apa;
}

export function parseSources(xml: string): { sources: Source[]; style: CitationStyle } {
  const doc = parseXml(xml);
  const root = doc.documentElement;
  const sources = Array.from(root.getElementsByTagNameNS(B_NS, 'Source')).map(
    (el): Source => ({
      tag: text(el, 'Tag'),
      kind: KIND_OF[text(el, 'SourceType')] ?? 'book',
      author: readAuthor(el),
      title: text(el, 'Title'),
      year: text(el, 'Year'),
      publisher: text(el, 'Publisher'),
      city: text(el, 'City'),
      url: text(el, 'URL'),
      journal: text(el, 'JournalName') || text(el, 'PeriodicalTitle'),
      number: text(el, 'StandardNumber'),
      lang:
        text(el, 'LCID') === LCID.ar
          ? 'ar'
          : text(el, 'LCID')
            ? 'en'
            : strongDirection(text(el, 'Title')) === 'rtl'
              ? 'ar'
              : 'en',
      guid: text(el, 'Guid') || `{${crypto.randomUUID().toUpperCase()}}`,
    })
  );
  return {
    sources,
    style: styleOf(root.getAttribute('StyleName')),
  };
}

export function sourcesXml(sources: Source[], style: CitationStyle): string {
  const doc = parseXml(`<b:Sources xmlns:b="${B_NS}"/>`);
  const root = doc.documentElement;
  root.setAttribute('SelectedStyle', STYLE_XSL[style]);
  root.setAttribute('StyleName', style);
  root.setAttribute('Version', '6');
  const add = (parent: Element, name: string, value?: string) => {
    const el = doc.createElementNS(B_NS, `b:${name}`);
    if (value !== undefined) el.textContent = value;
    parent.appendChild(el);
    return el;
  };
  for (const s of sources) {
    const el = add(root, 'Source');
    add(el, 'Tag', s.tag);
    add(el, 'SourceType', isPlaceholder(s) ? 'Placeholder' : SOURCE_TYPE[s.kind]);
    add(el, 'Guid', s.guid);
    add(el, 'LCID', LCID[s.lang]);
    if (s.author.trim()) {
      const role = add(add(el, 'Author'), 'Author');
      if (s.kind === SourceKind.Law) add(role, 'Corporate', s.author.trim());
      else {
        const list = add(role, 'NameList');
        for (const p of people(s.author)) {
          const person = add(list, 'Person');
          add(person, 'Last', p.last);
          if (p.first) add(person, 'First', p.first);
        }
      }
    }
    const fields: [string, string][] = [
      ['Title', s.title],
      ['Year', s.year],
      ['City', s.city],
      ['Publisher', s.publisher],
      [
        s.kind === SourceKind.Article ? 'JournalName' : 'PeriodicalTitle',
        s.kind === SourceKind.Article ? s.journal : '',
      ],
      ['StandardNumber', s.number],
      ['URL', s.url],
    ];
    for (const [name, value] of fields) if (value.trim()) add(el, name, value.trim());
  }
  return new XMLSerializer().serializeToString(doc);
}

async function findPart(pkg: DocxPackage): Promise<string | null> {
  for (const p of pkg.paths()) {
    if (!/^customXml\/item\d+\.xml$/.test(p)) continue;
    const doc = await pkg.xml(p).catch(() => null);
    if (doc?.documentElement.namespaceURI === B_NS && doc.documentElement.localName === 'Sources')
      return p;
  }
  return null;
}

export async function readSources(
  pkg: DocxPackage
): Promise<{ sources: Source[]; style: CitationStyle; found: boolean }> {
  const part = await findPart(pkg);
  if (!part) return { sources: [], style: CitationStyle.Apa, found: false };
  try {
    return { ...parseSources((await pkg.text(part))!), found: true };
  } catch {
    return { sources: [], style: CitationStyle.Apa, found: true };
  }
}

/** Writes the bibliography part, adding it with its properties part and relationships the first time. */
export async function writeSources(pkg: DocxPackage, sources: Source[], style: CitationStyle) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const body = head + sourcesXml(sources, style);
  const existing = await findPart(pkg);
  if (existing) return pkg.write(existing, body);
  let n = 1;
  while (pkg.has(`customXml/item${n}.xml`)) n++;
  const item = `customXml/item${n}.xml`;
  const props = `customXml/itemProps${n}.xml`;
  pkg.write(item, body);
  pkg.write(
    props,
    `${head}<ds:datastoreItem ds:itemID="{${crypto.randomUUID().toUpperCase()}}" xmlns:ds="${DS}"><ds:schemaRefs><ds:schemaRef ds:uri="${B_NS}"/></ds:schemaRefs></ds:datastoreItem>`
  );
  await pkg.setContentType(item, null);
  await pkg.setContentType(
    props,
    'application/vnd.openxmlformats-officedocument.customXmlProperties+xml'
  );
  await pkg.addRelationship(item, `${REL}/customXmlProps`, `itemProps${n}.xml`);
  await pkg.addRelationship(pkg.mainPart, `${REL}/customXml`, `../customXml/item${n}.xml`);
}

// ---- citations and the bibliography ----

export const citationCode = (s: Source) => `CITATION ${s.tag} \\l ${LCID[s.lang]}`;

export function readCitation(code: string): { tag: string } | null {
  const m = /^\s*CITATION\s+(\S+)/i.exec(code);
  return m ? { tag: m[1] } : null;
}

export const bibliographyCode = (style: CitationStyle) =>
  `BIBLIOGRAPHY \\l ${style === CitationStyle.Arabic ? LCID.ar : LCID.en}`;

export const isBibliography = (code: string) => /^\s*BIBLIOGRAPHY\b/i.test(code);
export const bibliographyLang = (code: string) => (switchArg(code, 'l') === LCID.ar ? 'ar' : 'en');

const initials = (first: string) =>
  first
    .split(/\s+/)
    .filter(Boolean)
    .map(w => `${[...w][0]}.`)
    .join(' ');

function citeNames(s: Source, style: CitationStyle): string {
  const list = people(s.author);
  if (!list.length) return s.title;
  if (s.kind === SourceKind.Law) return s.author.trim();
  const names = list.map(p => p.last);
  if (style === CitationStyle.Arabic)
    return names.length > 2 ? `${names[0]} وآخرون` : names.join(' و');
  if (style === CitationStyle.Apa)
    return names.length > 2 ? `${names[0]} et al.` : names.join(' & ');
  const most = style === CitationStyle.Chicago ? 3 : 2;
  return names.length > most ? `${names[0]} et al.` : joinAnd(names);
}

/** "A", "A and B", "A, B, and C": how MLA and Chicago list names. */
const joinAnd = (names: string[]) =>
  names.length < 3
    ? names.join(' and ')
    : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;

/**
 * The text a CITATION field shows: (Author, Year) in APA, (المؤلف، السنة) in the Arabic style,
 * (Author) in MLA and (Author Year) in Chicago's author-date form.
 */
export function formatCitation(s: Source, style: CitationStyle): string {
  if (isPlaceholder(s)) return `(${s.tag})`;
  if (style === CitationStyle.Arabic) return `(${citeNames(s, style)}، ${s.year.trim() || 'د.ت'})`;
  if (style === CitationStyle.Mla) return `(${citeNames(s, style)})`;
  if (style === CitationStyle.Chicago) return `(${citeNames(s, style)} ${s.year.trim() || 'n.d.'})`;
  return `(${citeNames(s, style)}, ${s.year.trim() || 'n.d.'})`;
}

/** A bibliography entry as pieces of text, the italic ones flagged. */
export function formatEntry(s: Source, style: CitationStyle): { text: string; italic: boolean }[] {
  if (style === CitationStyle.Mla || style === CitationStyle.Chicago)
    return fullNameEntry(s, style);
  const ar = style === CitationStyle.Arabic;
  const year = s.year.trim() || (ar ? 'د.ت' : 'n.d.');
  const list = people(s.author);
  const authors =
    s.kind === SourceKind.Law || !list.length
      ? s.author.trim()
      : ar
        ? list.map(p => (p.first ? `${p.last}، ${p.first}` : p.last)).join(' و')
        : list
            .map(p => (p.first ? `${p.last}, ${initials(p.first)}` : p.last))
            .join(list.length > 2 ? ', ' : ' & ');
  const out: { text: string; italic: boolean }[] = [];
  const add = (text: string, italic = false) => text && out.push({ text, italic });
  const lead = authors || s.title;
  add(`${lead}${lead.endsWith('.') ? '' : '.'} (${year}). `);
  if (authors) {
    const italicTitle = s.kind !== SourceKind.Article;
    add(
      s.title.trim() + (s.number.trim() ? ` (${ar ? 'رقم' : 'No.'} ${s.number.trim()})` : ''),
      italicTitle
    );
    add('. ');
  } else if (s.number.trim()) add(`(${ar ? 'رقم' : 'No.'} ${s.number.trim()}). `);
  if (s.kind === SourceKind.Article && s.journal.trim()) (add(s.journal.trim(), true), add('. '));
  const place = [s.city.trim(), s.publisher.trim()].filter(Boolean).join(': ');
  if (place) add(place + '. ');
  if (s.url.trim()) add(ar ? `متاح على: ${s.url.trim()}` : `Retrieved from ${s.url.trim()}`);
  const last = out[out.length - 1];
  if (last) last.text = last.text.trimEnd();
  return out;
}

/**
 * MLA and Chicago entries: the first author inverted with the full first name, the rest in reading
 * order. MLA puts the year last (Title. Publisher, Year.), Chicago right after the authors
 * (Year. Title. City: Publisher.).
 */
function fullNameEntry(s: Source, style: CitationStyle): { text: string; italic: boolean }[] {
  const mla = style === CitationStyle.Mla;
  const list = people(s.author);
  const authors =
    s.kind === SourceKind.Law || !list.length
      ? s.author.trim()
      : joinAnd(
          list.map((p, i) =>
            !p.first ? p.last : i ? `${p.first} ${p.last}` : `${p.last}, ${p.first}`
          )
        );
  const year = s.year.trim() || 'n.d.';
  const out: { text: string; italic: boolean }[] = [];
  const add = (text: string, italic = false) => text && out.push({ text, italic });
  const stop = (text: string) => (/[.?!]$/.test(text) ? text : `${text}.`);
  if (authors) add(`${stop(authors)} `);
  if (!mla) add(`${year}. `);
  const title = s.title.trim() + (s.number.trim() ? ` (No. ${s.number.trim()})` : '');
  if (s.kind === SourceKind.Article) add(`"${stop(title)}" `);
  else (add(title, true), add('. '));
  if (s.kind === SourceKind.Article && s.journal.trim())
    (add(s.journal.trim(), true), add(mla ? ', ' : '. '));
  const publisher = s.publisher.trim();
  const city = s.city.trim();
  if (mla) add(`${[publisher, year].filter(Boolean).join(', ')}. `);
  else if (publisher || city) add(`${[city, publisher].filter(Boolean).join(': ')}. `);
  if (s.url.trim()) add(`${s.url.trim()}.`);
  const last = out[out.length - 1];
  if (last) last.text = last.text.trimEnd();
  return out;
}

const AR = new Intl.Collator('ar');
const EN = new Intl.Collator('en', { sensitivity: 'base' });
const sortKey = (s: Source) => (people(s.author)[0]?.last ?? s.author) || s.title;

/** Cited sources sorted by first author (or title): Arabic and other scripts each by their own collation. */
export function sortSources(list: Source[], style: CitationStyle): Source[] {
  const isAr = (s: Source) => strongDirection(sortKey(s)) === 'rtl';
  const ar = list
    .filter(isAr)
    .sort((a, b) => AR.compare(sortKey(a), sortKey(b)) || a.year.localeCompare(b.year));
  const en = list
    .filter(s => !isAr(s))
    .sort((a, b) => EN.compare(sortKey(a), sortKey(b)) || a.year.localeCompare(b.year));
  return style === CitationStyle.Arabic ? [...ar, ...en] : [...en, ...ar];
}

/** Bibliography paragraphs, a hanging indent each, Arabic entries right to left. */
export function bibliographyParagraphs(
  list: Source[],
  style: CitationStyle,
  styleId: string | null
): Paragraph[] {
  return sortSources(list, style).map(s => {
    const pieces = formatEntry(s, style);
    const rtl =
      style === CitationStyle.Arabic || strongDirection(pieces.map(x => x.text).join('')) === 'rtl';
    const p = styledParagraph(styleId, rtl, pPr =>
      styleId ? pPr : withProp(pPr, 'pPr', 'ind', make('ind', { left: '720', hanging: '720' }))
    );
    for (const piece of pieces) {
      const inl = textInline(piece.text, rtl ? withProp(null, 'rPr', 'rtl', make('rtl')) : null);
      if (piece.italic)
        inl.rPr = withProp(withProp(inl.rPr, 'rPr', 'i', make('i')), 'rPr', 'iCs', make('iCs'));
      p.inlines.push(inl);
    }
    return p;
  });
}
