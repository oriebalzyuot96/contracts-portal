import { t } from './i18n';
import { DEFAULT_FORMATTING, DEFAULT_SIGNERS, FIELD_META, FieldType, Formatting, newField, SignatureField, Signer } from './fields';
import { cssColor, fontName, isPictureDataUrl } from './safe';
import { DocxPackage } from './package';
import { parseXml } from './xml';

export type { SignatureField };

const NS = 'urn:digital-contracts:signature-fields:v1';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DS = 'http://schemas.openxmlformats.org/officeDocument/2006/customXml';

const round = (n: number) => Math.round(n * 100) / 100;

async function findPart(pkg: DocxPackage): Promise<string | null> {
  for (const p of pkg.paths()) {
    if (!/^customXml\/item\d+\.xml$/.test(p)) continue;
    const doc = await pkg.xml(p).catch(() => null);
    if (doc?.documentElement.namespaceURI === NS) return p;
  }
  return null;
}

const CORE = ['id', 'label', 'page', 'x', 'y', 'width', 'height', 'type'];
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype', ...CORE]);

const num = (v: string | null, fallback = 0) => (Number.isFinite(+(v ?? '')) && v !== null && v !== '' ? +v : fallback);

/** Formatting restored from the file: colours and font names are checked before they reach CSS. */
function savedFormatting(v: unknown): Formatting | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const f = v as Record<string, unknown>;
  const str = (k: string) => (typeof f[k] === 'string' ? (f[k] as string) : '');
  const align = str('align');
  return {
    fontFamily: fontName(str('fontFamily'), DEFAULT_FORMATTING.fontFamily),
    background: cssColor(str('background')) ?? '',
    bold: f['bold'] === true,
    italic: f['italic'] === true,
    underline: f['underline'] === true,
    color: cssColor(str('color')) ?? DEFAULT_FORMATTING.color,
    borderColor: cssColor(str('borderColor')) ?? '',
    align: align === 'center' || align === 'end' ? align : 'start',
  };
}

/**
 * The extra settings of a field, stored as JSON in the file. Only plain values are kept: broken JSON,
 * prototype keys, objects in odd places and non-picture data: values are dropped.
 */
function savedData(raw: string | null): Partial<SignatureField> {
  let v: unknown;
  try {
    v = JSON.parse(raw ?? '{}');
  } catch {
    return {};
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, unknown> = Object.create(null);
  for (const [k, x] of Object.entries(v)) {
    if (UNSAFE_KEYS.has(k)) continue;
    if (k === 'formatting') out[k] = savedFormatting(x);
    else if (k === 'options') out[k] = Array.isArray(x) ? x.filter((o) => typeof o === 'string').slice(0, 500) : undefined;
    else if (k === 'value') out[k] = typeof x === 'boolean' || x === null || (typeof x === 'string' && (!x.startsWith('data:') || isPictureDataUrl(x))) ? x : null;
    else if (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean') out[k] = x;
  }
  return out as Partial<SignatureField>;
}

const fieldType = (t: string | null): FieldType => (t && Object.hasOwn(FIELD_META, t) ? (t as FieldType) : 'Signature');

export async function readSignatureFields(pkg: DocxPackage): Promise<{ fields: SignatureField[]; signers: Signer[] }> {
  const part = await findPart(pkg);
  const signers = DEFAULT_SIGNERS.map((s) => ({ ...s, name: t(s.name) }));
  if (!part) return { fields: [], signers };
  const doc = (await pkg.xml(part))!;
  const kids = Array.from(doc.documentElement.children);
  const saved = kids.filter((k) => k.localName === 'signer').map((s) => ({
    id: s.getAttribute('id') ?? '', name: s.getAttribute('name') ?? '', color: cssColor(s.getAttribute('color')) ?? '#7c3aed',
  }));
  const list = saved.length ? saved : signers;
  const fields = kids.filter((k) => k.localName === 'field').map((f, i) => {
    const base = newField(fieldType(f.getAttribute('type')), Math.max(1, Math.floor(num(f.getAttribute('page'), 1))), 0, 0, list[0].id, i + 1);
    return {
      ...base,
      id: f.getAttribute('id') ?? crypto.randomUUID(),
      label: f.getAttribute('label') ?? '',
      x: num(f.getAttribute('x')),
      y: num(f.getAttribute('y')),
      width: num(f.getAttribute('width')),
      height: num(f.getAttribute('height')),
      ...savedData(f.getAttribute('data')),
    };
  });
  return { fields, signers: list };
}

function fieldsXml(fields: SignatureField[], signers: Signer[]): string {
  const doc = parseXml(`<signatureFields xmlns="${NS}" unit="pt" origin="top-left"/>`);
  for (const s of signers) {
    const el = doc.createElementNS(NS, 'signer');
    el.setAttribute('id', s.id);
    el.setAttribute('name', s.name);
    el.setAttribute('color', s.color);
    doc.documentElement.appendChild(el);
  }
  for (const f of fields) {
    const el = doc.createElementNS(NS, 'field');
    el.setAttribute('id', f.id);
    el.setAttribute('label', f.label);
    el.setAttribute('page', String(f.page));
    el.setAttribute('x', String(round(f.x)));
    el.setAttribute('y', String(round(f.y)));
    el.setAttribute('width', String(round(f.width)));
    el.setAttribute('height', String(round(f.height)));
    el.setAttribute('type', f.type);
    const rest = Object.fromEntries(Object.entries(f).filter(([k, v]) => !CORE.includes(k) && v !== undefined));
    el.setAttribute('data', JSON.stringify(rest));
    doc.documentElement.appendChild(el);
  }
  return new XMLSerializer().serializeToString(doc);
}

/** Stores the fields as a Custom XML Data Storage part (Part 1, 22.5), which Word keeps on resave. */
export async function writeSignatureFields(pkg: DocxPackage, fields: SignatureField[], signers: Signer[]) {
  const existing = await findPart(pkg);
  if (!existing && !fields.length) return;
  const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  if (existing) {
    pkg.write(existing, header + fieldsXml(fields, signers));
    return;
  }
  let n = 1;
  while (pkg.has(`customXml/item${n}.xml`)) n++;
  const item = `customXml/item${n}.xml`;
  const guid = `{${crypto.randomUUID().toUpperCase()}}`;
  pkg.write(item, header + fieldsXml(fields, signers));
  pkg.write(
    `customXml/itemProps${n}.xml`,
    `${header}<ds:datastoreItem ds:itemID="${guid}" xmlns:ds="${DS}"><ds:schemaRefs><ds:schemaRef ds:uri="${NS}"/></ds:schemaRefs></ds:datastoreItem>`,
  );
  await pkg.setContentType(item, null);
  await pkg.setContentType(
    `customXml/itemProps${n}.xml`,
    'application/vnd.openxmlformats-officedocument.customXmlProperties+xml',
  );
  await pkg.addRelationship(item, `${REL}/customXmlProps`, `itemProps${n}.xml`);
  await pkg.addRelationship(pkg.mainPart, `${REL}/customXml`, `../customXml/item${n}.xml`);
}
