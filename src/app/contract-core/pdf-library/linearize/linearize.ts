/**
 * Writes a linearized ("fast web view") file, ISO 32000-1 Annex F:
 *
 *   header, parameter dictionary, first-page cross-reference table and trailer, catalog, primary
 *   hint stream, first page (its page object, then everything it uses), the other pages in order
 *   (each with the objects only it uses), objects several pages share, all other objects, and the
 *   main cross-reference table.
 *
 * The first-page section holds the highest object numbers and the main table the rest, so each
 * table is one contiguous subsection. Both are classic tables and no object streams are written.
 * Every offset in the parameter dictionary and the first-page trailer is written at a fixed width,
 * so the file is laid out once and the numbers are patched in afterwards. Encrypted documents are
 * refused (decrypt first); signed documents are refused unless signatures may break.
 */
import { ByteWriter } from '../byte-writer';
import { PdfDocument } from '../document';
import { SaveMode } from '../enums/save-mode.enum';
import { deflate } from '../filters/flate';
import { PdfRef, type PdfObject } from '../objects';
import { INHERITED_KEYS } from '../constants/page-tree.constants';
import { latin1Bytes } from '../text-encoding';
import { reachableObjects } from '../writer';
import { encodeHintTables } from './hint-tables';
import { planLinearization } from './layout';
import { type LinearPlan } from '../models/linearize-linear-plan.model';
import { LinearizeRefusal } from '../enums/linearize-refusal.enum';
import { PdfLinearizeError } from './linearize.errors';
import type { HintTables, LinearizeOptions } from '../types/linearize.types';
import type { Chunk } from '../models/linearize-chunk.model';

const WIDTH = 10;
const field = (value: number) => String(value).padEnd(WIDTH, ' ');
const PLACEHOLDER = ' '.repeat(WIDTH);

/** A clean copy to lay out: page tree written, drawing flushed, streams compressed, no object streams. */
async function normalized(
  input: PdfDocument | Uint8Array,
  options: LinearizeOptions
): Promise<PdfDocument> {
  const doc =
    input instanceof PdfDocument ? input : await PdfDocument.load(input, { updateMetadata: false });
  if (doc.isEncrypted)
    throw new PdfLinearizeError(
      LinearizeRefusal.Encrypted,
      'Encrypted documents are not linearized; save it decrypted first'
    );
  if (doc.isSigned() && !options.allowBreakingSignatures)
    throw new PdfLinearizeError(
      LinearizeRefusal.Signed,
      'Linearizing rewrites the file and invalidates its signatures; pass allowBreakingSignatures'
    );
  if (doc.getPageCount() === 0)
    throw new PdfLinearizeError(
      LinearizeRefusal.NoPages,
      'A document without pages cannot be linearized'
    );
  const bytes = await doc.save({
    mode: SaveMode.Full,
    useObjectStreams: false,
    addDefaultPage: false,
    allowBreakingSignatures: true,
    dedupe: options.dedupe,
  });
  const copy = await PdfDocument.load(bytes, { updateMetadata: false });
  for (const page of copy.getPages())
    for (const key of INHERITED_KEYS) {
      const value = page.node.has(key) ? undefined : page.getInheritable(key);
      if (value !== undefined) page.node.set(key, value);
    }
  return copy;
}
function serializeObject(
  objectNumber: number,
  object: PdfObject,
  remap: (ref: PdfRef) => PdfRef
): Uint8Array {
  const out = new ByteWriter(256);
  out.remap = remap;
  out.ascii(`${objectNumber} 0 obj\n`);
  object.write(out);
  out.ascii('\nendobj\n');
  return out.result().slice();
}

function xrefTable(first: number, offsets: number[]): string {
  const rows = offsets.map(offset =>
    offset < 0 ? '0000000000 65535 f\r\n' : `${String(offset).padStart(10, '0')} 00000 n\r\n`
  );
  return `xref\n${first} ${offsets.length}\n${rows.join('')}`;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Writes `input` linearized. A document passed in is saved in full first (its ID is refreshed). */
export async function linearize(
  input: PdfDocument | Uint8Array,
  options: LinearizeOptions = {}
): Promise<Uint8Array> {
  const doc = await normalized(input, options);
  const context = doc.context;
  const info = context.trailerInfo;
  const objects = reachableObjects(context, [info.Root, info.Info]);
  const plan: LinearPlan = planLinearization(doc, new Set(objects.keys()));
  const mainOrder = [...plan.pages.flat(), ...plan.shared, ...plan.other];
  const firstCount = 3 + plan.firstPage.length;
  const linNumber = mainOrder.length + 1;
  const size = linNumber + firstCount;
  const renumber = new Map<number, number>();
  mainOrder.forEach((n, i) => renumber.set(n, i + 1));
  renumber.set(plan.catalog, linNumber + 1);
  const hintNumber = linNumber + 2;
  plan.firstPage.forEach((n, i) => renumber.set(n, linNumber + 3 + i));
  const refs = new Map<number, PdfRef>();
  const remap = (ref: PdfRef): PdfRef => {
    const n = renumber.get(ref.objectNumber) ?? 0;
    let mapped = refs.get(n);
    if (!mapped) refs.set(n, (mapped = new PdfRef(n, 0)));
    return mapped;
  };
  const chunk = (n: number): Chunk => ({
    objectNumber: renumber.get(n)!,
    bytes: serializeObject(renumber.get(n)!, objects.get(n)!, remap),
  });
  const catalogChunk = chunk(plan.catalog);
  const firstChunks = plan.firstPage.map(chunk);
  const pageChunks = plan.pages.map(list => list.map(chunk));
  const sharedChunks = plan.shared.map(chunk);
  const otherChunks = plan.other.map(chunk);

  const version = doc.loadReport && doc.loadReport.version > '1.7' ? doc.loadReport.version : '1.7';
  const header = concat([
    latin1Bytes(`%PDF-${version}\n%`),
    Uint8Array.of(0xe2, 0xe3, 0xcf, 0xd3, 0x0a),
  ]);
  const pageCount = doc.getPageCount();
  const firstPageObject = renumber.get(plan.firstPage[0])!;
  const linText = (l: string, h0: string, h1: string, e: string, t: string) =>
    `${linNumber} 0 obj\n<< /Linearized 1 /L ${l} /H [ ${h0} ${h1} ] /O ${firstPageObject} /E ${e} /N ${pageCount} /T ${t} >>\nendobj\n`;
  const linLength = linText(PLACEHOLDER, PLACEHOLDER, PLACEHOLDER, PLACEHOLDER, PLACEHOLDER).length;
  const ids = (() => {
    const out = new ByteWriter(128);
    out.ascii(`/Root ${linNumber + 1} 0 R`);
    if (info.Info instanceof PdfRef) out.ascii(` /Info ${remap(info.Info).tag}`);
    if (info.ID) {
      out.ascii(' /ID ');
      info.ID.write(out);
    }
    return String.fromCharCode(...out.result());
  })();
  const firstTrailer = (prev: string) =>
    `trailer\n<< /Size ${size} /Prev ${prev} ${ids} >>\nstartxref\n0\n%%EOF\n`;
  const firstXrefLength =
    xrefTable(linNumber, new Array<number>(firstCount).fill(0)).length +
    firstTrailer(PLACEHOLDER).length;

  // Offsets as if the hint stream were absent: what the hint tables record.
  let at = header.length + linLength + firstXrefLength;
  const offsetOf = new Map<number, number>();
  const place = (c: Chunk) => {
    offsetOf.set(c.objectNumber, at);
    at += c.bytes.length;
  };
  place(catalogChunk);
  const hintAt = at;
  firstChunks.forEach(place);
  const endOfFirstPage = at;
  const pageStarts = [offsetOf.get(firstPageObject)!];
  for (const list of pageChunks) {
    pageStarts.push(at);
    list.forEach(place);
  }
  const sharedStart = at;
  sharedChunks.forEach(place);
  otherChunks.forEach(place);
  const mainXrefAt = at;

  const sharedIndex = new Map<number, number>();
  plan.firstPage.forEach((n, i) => sharedIndex.set(n, i));
  plan.shared.forEach((n, i) => sharedIndex.set(n, plan.firstPage.length + i));
  const pageEnds = [...pageStarts.slice(1), sharedStart];
  pageEnds[0] = endOfFirstPage;
  const hints: HintTables = {
    firstPageOffset: pageStarts[0],
    pages: plan.uses.map((uses, i) => {
      const length = pageEnds[i] - pageStarts[i];
      return {
        objectCount: i === 0 ? firstChunks.length : pageChunks[i - 1].length,
        length,
        sharedIdentifiers: uses
          .filter(n => plan.sharedUse.has(n) && sharedIndex.has(n))
          .map(n => sharedIndex.get(n)!),
        contentOffset: 0,
        contentLength: length,
      };
    }),
    firstSharedObject: sharedChunks[0]?.objectNumber ?? 0,
    firstSharedOffset: sharedChunks.length ? sharedStart : 0,
    firstPageGroupCount: firstChunks.length,
    groups: [...firstChunks, ...sharedChunks].map(c => ({
      length: c.bytes.length,
      objectCount: 1,
    })),
  };
  const { data, sharedOffset } = encodeHintTables(hints);
  const packed = await deflate(data);
  const hintBody = packed ?? data;
  const hintChunk: Chunk = {
    objectNumber: hintNumber,
    bytes: concat([
      latin1Bytes(
        `${hintNumber} 0 obj\n<< /S ${sharedOffset}${packed ? ' /Filter /FlateDecode' : ''} /Length ${hintBody.length} >>\nstream\n`
      ),
      hintBody,
      latin1Bytes('\nendstream\nendobj\n'),
    ]),
  };
  const shift = hintChunk.bytes.length;
  const real = (offset: number) => (offset >= hintAt ? offset + shift : offset);

  const mainOffsets = [-1, ...mainOrder.map(n => real(offsetOf.get(renumber.get(n)!)!))];
  const mainXref = xrefTable(0, mainOffsets);
  const mainTail = `trailer\n<< /Size ${size} ${ids} >>\nstartxref\n${header.length + linLength}\n%%EOF\n`;
  const length = real(mainXrefAt) + mainXref.length + mainTail.length;
  const mainEntryAt = real(mainXrefAt) + `xref\n0 ${mainOffsets.length}`.length;
  const firstOffsets = [
    header.length,
    real(offsetOf.get(linNumber + 1)!),
    hintAt,
    ...firstChunks.map(c => real(offsetOf.get(c.objectNumber)!)),
  ];
  const lin = linText(
    field(length),
    field(hintAt),
    field(shift),
    field(real(endOfFirstPage)),
    field(mainEntryAt)
  );
  const out = concat([
    header,
    latin1Bytes(lin),
    latin1Bytes(xrefTable(linNumber, firstOffsets) + firstTrailer(field(real(mainXrefAt)))),
    catalogChunk.bytes,
    hintChunk.bytes,
    ...firstChunks.map(c => c.bytes),
    ...pageChunks.flat().map(c => c.bytes),
    ...sharedChunks.map(c => c.bytes),
    ...otherChunks.map(c => c.bytes),
    latin1Bytes(mainXref + mainTail),
  ]);
  if (out.length !== length) throw new Error('Linearized layout did not match the bytes written');
  return out;
}
