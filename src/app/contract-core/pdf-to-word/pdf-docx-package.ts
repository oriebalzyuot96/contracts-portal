import { zipSync } from 'fflate';
import { loadZip } from '../word/engine/zip';
import { footnotesXml } from './pdf-docx-footnotes';
import { escapeXml, HEAD } from './pdf-docx-xml';
import { runningPartXml } from './pdf-docx-running-xml';
import type { DocxBackground, DocxFootnote, DocxFrame, DocxHeaderLine, DocxRunningText } from './pdf-docx.types';

const PACKAGE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const OFFICE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const WORD_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const NUMBERING_REL_ID = 'rId4';
const FOOTNOTES_REL_ID = 'rId5';
const STORE_EXT = /\.(?:png|jpe?g|gif|webp)$/i;

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);

function zipEntries(entries: Record<string, Uint8Array>, forLayout: boolean): Uint8Array {
  const payload: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
  for (const [name, data] of Object.entries(entries)) {
    payload[name] = forLayout || STORE_EXT.test(name) ? [data, { level: 0 }] : data;
  }
  return zipSync(payload);
}

export interface BuiltDocument {
  xml: string;
  running: DocxRunningText;
  frame: DocxFrame;
  numbering: string;
  /** How many pages the PDF had after its running text was split off. */
  pageCount: number;
  /** What each page starts with, to find where it starts in a layout. */
  pageKeys: string[];
  footnotes: DocxFootnote[];
  media: { relId: string; name: string; data: Uint8Array; mime: DocxBackground['mime'] }[];
  /** The header and footer parts, one per distinct set of running lines. */
  parts: RunningPart[];
}

export interface RunningPart {
  readonly kind: 'hdr' | 'ftr';
  readonly relId: string;
  readonly name: string;
  readonly lines: readonly DocxHeaderLine[];
}

function entriesOf(built: BuiltDocument, forLayout = false): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const defaults = ['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>', '<Default Extension="xml" ContentType="application/xml"/>'];
  const overrides = [
    `<Override PartName="/word/document.xml" ContentType="${WORD_CT}.document.main+xml"/>`,
    `<Override PartName="/word/styles.xml" ContentType="${WORD_CT}.styles+xml"/>`,
  ];
  const rels = [`<Relationship Id="rId1" Type="${OFFICE_REL}/styles" Target="styles.xml"/>`];
  const formats = new Set<string>();
  for (const { relId, name, data, mime } of built.media) {
    files[`word/${name}`] = forLayout ? new Uint8Array(0) : data;
    rels.push(`<Relationship Id="${relId}" Type="${OFFICE_REL}/image" Target="${escapeXml(name)}"/>`);
    formats.add(mime === 'image/png' ? 'png' : 'jpg');
  }
  if (formats.has('png')) defaults.push('<Default Extension="png" ContentType="image/png"/>');
  if (formats.has('jpg')) defaults.push('<Default Extension="jpg" ContentType="image/jpeg"/>');
  if (built.numbering) {
    files['word/numbering.xml'] = enc(built.numbering);
    overrides.push(`<Override PartName="/word/numbering.xml" ContentType="${WORD_CT}.numbering+xml"/>`);
    rels.push(`<Relationship Id="${NUMBERING_REL_ID}" Type="${OFFICE_REL}/numbering" Target="numbering.xml"/>`);
  }
  if (built.footnotes.length) {
    files['word/footnotes.xml'] = enc(footnotesXml(built.footnotes));
    overrides.push(`<Override PartName="/word/footnotes.xml" ContentType="${WORD_CT}.footnotes+xml"/>`);
    rels.push(`<Relationship Id="${FOOTNOTES_REL_ID}" Type="${OFFICE_REL}/footnotes" Target="footnotes.xml"/>`);
  }
  for (const part of built.parts) {
    files[`word/${part.name}`] = enc(runningPartXml(part.kind, part.lines, built.frame));
    overrides.push(`<Override PartName="/word/${part.name}" ContentType="${WORD_CT}.${part.kind === 'hdr' ? 'header' : 'footer'}+xml"/>`);
    rels.push(`<Relationship Id="${part.relId}" Type="${OFFICE_REL}/${part.kind === 'hdr' ? 'header' : 'footer'}" Target="${part.name}"/>`);
  }
  files['[Content_Types].xml'] = enc(
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${defaults.join('')}${overrides.join('')}</Types>`
  );
  files['_rels/.rels'] = enc(
    `${HEAD}<Relationships xmlns="${PACKAGE_REL}"><Relationship Id="rId1" Type="${OFFICE_REL}/officeDocument" Target="word/document.xml"/></Relationships>`
  );
  files['word/_rels/document.xml.rels'] = enc(`${HEAD}<Relationships xmlns="${PACKAGE_REL}">${rels.join('')}</Relationships>`);
  files['word/styles.xml'] = enc(
    `${HEAD}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:widowControl w:val="0"/><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`
  );
  files['word/document.xml'] = enc(built.xml);
  return files;
}

/**
 * The built document as a .docx. A package made only to be laid out keeps the one-pixel stand-ins
 * it was given and is stored uncompressed: a layout places a picture by the size the document
 * gives it.
 */
export async function pack(built: BuiltDocument, forLayout = false): Promise<Uint8Array> {
  const files = entriesOf(built, forLayout);
  try {
    return zipEntries(files, forLayout);
  } catch {
    const zip = new (await loadZip())();
    for (const [path, data] of Object.entries(files)) zip.file(path, data);
    return zip.generateAsync({ type: 'uint8array', compression: forLayout ? 'STORE' : 'DEFLATE' });
  }
}