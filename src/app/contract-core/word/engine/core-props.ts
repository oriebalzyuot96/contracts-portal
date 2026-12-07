/** The document title in the package's core properties (docProps/core.xml, OPC Part 2, 11). */
import { DocxPackage } from './package';
import { parseXml, serializeXml } from './xml';

const CP = 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties';
const DC = 'http://purl.org/dc/elements/1.1/';
const CORE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties';
const CORE_CT = 'application/vnd.openxmlformats-package.core-properties+xml';

async function corePath(pkg: DocxPackage): Promise<string | null> {
  const rel = (await pkg.rels('')).find((r) => r.type === CORE_REL || r.type.endsWith('/core-properties'));
  return rel ? pkg.resolveTarget('', rel.target) : null;
}

export async function readTitle(pkg: DocxPackage): Promise<string> {
  return titleOf(await coreDoc(pkg));
}

/** Sets dc:title, creating the core properties part when the package has none. */
export async function writeTitle(pkg: DocxPackage, title: string) {
  let path = await corePath(pkg);
  const doc = (path ? await pkg.xml(path).catch(() => null) : null) ?? parseXml(`<cp:coreProperties xmlns:cp="${CP}" xmlns:dc="${DC}"/>`);
  const root = doc.documentElement;
  let el = doc.getElementsByTagNameNS(DC, 'title')[0];
  if (!el) {
    el = doc.createElementNS(DC, 'dc:title');
    root.insertBefore(el, root.firstChild);
  }
  el.textContent = title;
  if (!path) {
    path = 'docProps/core.xml';
    await pkg.addRelationship('', CORE_REL, path);
    await pkg.setContentType(path, CORE_CT);
  }
  pkg.write(path, serializeXml(doc));
}

/** Who last saved the document, or who created it. */
export async function readAuthor(pkg: DocxPackage): Promise<string> {
  return authorOf(await coreDoc(pkg));
}

/** When the file was last saved (dcterms:modified), in ms since the epoch, or null when unknown. */
export async function readModified(pkg: DocxPackage): Promise<number | null> {
  return modifiedOf(await coreDoc(pkg));
}

/** Title, author and last save time from one read of the core properties part. */
export async function readCoreProps(
  pkg: DocxPackage
): Promise<{ title: string; author: string; modified: number | null }> {
  const doc = await coreDoc(pkg);
  return { title: titleOf(doc), author: authorOf(doc), modified: modifiedOf(doc) };
}

async function coreDoc(pkg: DocxPackage): Promise<Document | null> {
  const path = await corePath(pkg);
  return path ? await pkg.xml(path).catch(() => null) : null;
}

function titleOf(doc: Document | null): string {
  return doc?.getElementsByTagNameNS(DC, 'title')[0]?.textContent?.trim() ?? '';
}

function authorOf(doc: Document | null): string {
  const pick = (ns: string, name: string) => doc?.getElementsByTagNameNS(ns, name)[0]?.textContent?.trim() ?? '';
  return pick(CP, 'lastModifiedBy') || pick(DC, 'creator');
}

function modifiedOf(doc: Document | null): number | null {
  const text = doc?.getElementsByTagNameNS('http://purl.org/dc/terms/', 'modified')[0]?.textContent?.trim();
  const t = text ? Date.parse(text) : NaN;
  return Number.isFinite(t) ? t : null;
}

const CUSTOM_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties';
const CUSTOM_CT = 'application/vnd.openxmlformats-officedocument.custom-properties+xml';
const CUSTOM_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/custom-properties';
const VT_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes';
const CUSTOM_FMTID = '{D5CDD505-2E9C-101B-9397-08002B2CF9AE}';

/** A user-defined document property (docProps/custom.xml). */
export interface CustomProp {
  name: string;
  value: string;
}

/** The descriptive properties of the document besides its title. */
export interface DocProps {
  subject: string;
  keywords: string;
  author: string;
  comments: string;
  category: string;
  custom: CustomProp[];
}

export const emptyProps = (): DocProps => ({
  subject: '',
  keywords: '',
  author: '',
  comments: '',
  category: '',
  custom: [],
});

/** Core elements by property, with the namespace each lives in. */
const CORE_FIELDS: { key: Exclude<keyof DocProps, 'custom'>; ns: string; tag: string; prefix: string }[] = [
  { key: 'subject', ns: DC, tag: 'subject', prefix: 'dc' },
  { key: 'author', ns: DC, tag: 'creator', prefix: 'dc' },
  { key: 'comments', ns: DC, tag: 'description', prefix: 'dc' },
  { key: 'keywords', ns: CP, tag: 'keywords', prefix: 'cp' },
  { key: 'category', ns: CP, tag: 'category', prefix: 'cp' },
];

async function customPath(pkg: DocxPackage): Promise<string | null> {
  const rel = (await pkg.rels('')).find(r => r.type === CUSTOM_REL || r.type.endsWith('/custom-properties'));
  return rel ? pkg.resolveTarget('', rel.target) : null;
}

export async function readProps(pkg: DocxPackage): Promise<DocProps> {
  const out = emptyProps();
  const path = await corePath(pkg);
  const doc = path ? await pkg.xml(path).catch(() => null) : null;
  for (const f of CORE_FIELDS) out[f.key] = doc?.getElementsByTagNameNS(f.ns, f.tag)[0]?.textContent?.trim() ?? '';
  const cPath = await customPath(pkg);
  const cDoc = cPath ? await pkg.xml(cPath).catch(() => null) : null;
  for (const el of Array.from(cDoc?.getElementsByTagNameNS(CUSTOM_NS, 'property') ?? [])) {
    const name = el.getAttribute('name');
    if (name) out.custom.push({ name, value: el.firstElementChild?.textContent ?? '' });
  }
  return out;
}

/** Writes the descriptive properties into the core and custom parts, creating them when missing. */
export async function writeProps(pkg: DocxPackage, props: DocProps) {
  let path = await corePath(pkg);
  const doc =
    (path ? await pkg.xml(path).catch(() => null) : null) ??
    parseXml(`<cp:coreProperties xmlns:cp="${CP}" xmlns:dc="${DC}"/>`);
  const root = doc.documentElement;
  for (const f of CORE_FIELDS) {
    let el = doc.getElementsByTagNameNS(f.ns, f.tag)[0];
    const value = props[f.key].trim();
    if (!el && !value) continue;
    if (!el) {
      el = doc.createElementNS(f.ns, `${f.prefix}:${f.tag}`);
      root.appendChild(el);
    }
    el.textContent = value;
  }
  if (!path) {
    path = 'docProps/core.xml';
    await pkg.addRelationship('', CORE_REL, path);
    await pkg.setContentType(path, CORE_CT);
  }
  pkg.write(path, serializeXml(doc));

  let cPath = await customPath(pkg);
  const named = props.custom.filter(c => c.name.trim());
  if (!cPath && !named.length) return;
  const cDoc = parseXml(`<Properties xmlns="${CUSTOM_NS}" xmlns:vt="${VT_NS}"/>`);
  named.forEach((c, i) => {
    const prop = cDoc.createElementNS(CUSTOM_NS, 'property');
    prop.setAttribute('fmtid', CUSTOM_FMTID);
    prop.setAttribute('pid', String(i + 2));
    prop.setAttribute('name', c.name.trim());
    const val = cDoc.createElementNS(VT_NS, 'vt:lpwstr');
    val.textContent = c.value;
    prop.appendChild(val);
    cDoc.documentElement.appendChild(prop);
  });
  if (!cPath) {
    cPath = 'docProps/custom.xml';
    await pkg.addRelationship('', CUSTOM_REL, cPath);
    await pkg.setContentType(cPath, CUSTOM_CT);
  }
  pkg.write(cPath, serializeXml(cDoc));
}

/** The value of a built-in or custom property by field name, for DOCPROPERTY fields. */
export function propValue(title: string, props: DocProps, name: string): string | null {
  const n = name.trim().toLowerCase();
  switch (n) {
    case 'title':
      return title;
    case 'subject':
      return props.subject;
    case 'author':
      return props.author;
    case 'keywords':
      return props.keywords;
    case 'comments':
      return props.comments;
    case 'category':
      return props.category;
    default:
      return props.custom.find(c => c.name.toLowerCase() === n)?.value ?? null;
  }
}
