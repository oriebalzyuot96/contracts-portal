/** Pictures, charts and diagrams of a document package: display URLs, new images and comparison keys. */
import { DocxError, DocxErrorReason } from './errors';
import { DocxPackage } from './package';
import { deferredSource, Producer } from './render/deferred';
import { chartProducer, diagramProducer, pictureProducer } from './render/sources';
import { WORKBOOK_CONTENT_TYPE } from './chart-workbook';
import { dataUrl, IMAGE_TYPES, REL, SVG } from './document-parts';

/** What the media helpers read and the URLs they hand out, which the document releases on dispose. */
export interface MediaContext {
  pkg: DocxPackage;
  urls: string[];
  deferred: string[];
  theme: Document | null;
  /** Display URL or deferred key of each picture file already registered, so parts that share a picture share it. */
  byPath?: Map<string, string>;
}

/** Registers a picture that is drawn when first shown (EMF, WMF, TIFF, charts, SmartArt). */
function defer(ctx: MediaContext, producer: Producer): string {
  const key = deferredSource(producer);
  ctx.deferred.push(key);
  return key;
}

/**
 * Display URL of a picture. An SVG can hold scripts, and a blob: URL opened in its own tab runs
 * them on the app's origin, so SVGs get a data: URL, which browsers never open as a page.
 */
export async function imageUrl(ctx: MediaContext, blob: Blob, type: string): Promise<string> {
  if (type === SVG) return dataUrl(new Blob([blob], { type: SVG }));
  const url = URL.createObjectURL(blob);
  ctx.urls.push(url);
  return url;
}

/** A PNG, JPEG or similar file, inflated from the zip only when a page first draws it. */
function rasterProducer(pkg: DocxPackage, path: string, type: string): Producer {
  return () => pkg.blob(path, type);
}

/** Display sources of a part's pictures, charts and diagrams, by relationship id. */
export async function loadMedia(
  ctx: MediaContext,
  part: string
): Promise<Map<string, string | null>> {
  const { pkg, theme } = ctx;
  const out = new Map<string, string | null>();
  const rels = (await pkg.rels(part)).filter(r => !r.external);
  for (const r of rels) {
    const path = pkg.resolveTarget(part, r.target);
    if (r.type.endsWith('/chart')) out.set(r.id, defer(ctx, chartProducer(pkg, path, theme)));
    else if (r.type.endsWith('/diagramData'))
      out.set(r.id, defer(ctx, diagramProducer(pkg, part, path, theme)));
    if (!r.type.endsWith('/image')) continue;
    const type = IMAGE_TYPES[path.split('.').pop()!.toLowerCase()];
    const shown = ctx.byPath?.get(path);
    if (shown) {
      out.set(r.id, shown);
      continue;
    }
    if (!pkg.has(path)) {
      out.set(r.id, null);
      continue;
    }
    // SVG stays a data URL: a blob: URL of SVG can run scripts if opened as a page.
    if (type === SVG) {
      const blob = await pkg.blob(path, type);
      if (blob) {
        const url = await imageUrl(ctx, blob, type);
        ctx.byPath?.set(path, url);
        out.set(r.id, url);
        continue;
      }
    } else if (type) {
      const key = defer(ctx, rasterProducer(pkg, path, type));
      ctx.byPath?.set(path, key);
      out.set(r.id, key);
      continue;
    }
    out.set(r.id, defer(ctx, pictureProducer(pkg, path)));
  }
  return out;
}

/** Adds an image file to the package under `owner` and returns its relationship and display URL. */
export async function addImageTo(
  ctx: MediaContext,
  owner: string,
  file: Blob,
  name: string
): Promise<{ relId: string; src: string }> {
  const { pkg } = ctx;
  const ext = (name.split('.').pop() ?? 'png').toLowerCase();
  const type = IMAGE_TYPES[ext];
  if (!type) throw new DocxError(DocxErrorReason.ImageType);
  // A number is free only when both the file and the relationship id on the owner are, since
  // pictures of different types would otherwise share one id.
  const ids = new Set((await pkg.rels(owner)).map(r => r.id));
  let n = 1;
  while (pkg.has(`word/media/dx-image${n}.${ext}`) || ids.has(`rIdDxImg${n}`)) n++;
  const path = `word/media/dx-image${n}.${ext}`;
  pkg.writeBytes(path, await file.arrayBuffer());
  await pkg.setDefaultType(ext, type);
  const dir = owner.slice(0, owner.lastIndexOf('/') + 1);
  const relId = `rIdDxImg${n}`;
  await pkg.addRelationship(
    owner,
    `${REL}/image`,
    path.startsWith(dir) ? path.slice(dir.length) : '/' + path,
    relId
  );
  return { relId, src: await imageUrl(ctx, file, type) };
}

const EXTERNAL_DATA = '<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData>';
const CHART_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml';

/**
 * Adds a chart part under `owner` and returns its relationship and a display source drawn on
 * first show. Each edit adds a new part, so undo can go back to the old relationship.
 */
export async function addChartTo(
  ctx: MediaContext,
  owner: string,
  xml: string,
  workbook?: Uint8Array
): Promise<{ relId: string; src: string }> {
  const { pkg, theme } = ctx;
  const ids = new Set((await pkg.rels(owner)).map(r => r.id));
  let n = 1;
  while (pkg.has(`word/charts/dx-chart${n}.xml`) || ids.has(`rIdDxChart${n}`)) n++;
  const path = `word/charts/dx-chart${n}.xml`;
  const body = workbook ? xml.replace('</c:chartSpace>', EXTERNAL_DATA + '</c:chartSpace>') : xml;
  pkg.writeBytes(path, new TextEncoder().encode(body).buffer as ArrayBuffer);
  await pkg.setContentType(path, CHART_CONTENT_TYPE);
  if (workbook) {
    const book = `word/embeddings/dx-sheet${n}.xlsx`;
    pkg.writeBytes(book, workbook.slice().buffer as ArrayBuffer);
    await pkg.setDefaultType('xlsx', WORKBOOK_CONTENT_TYPE);
    await pkg.addRelationship(path, `${REL}/package`, `../embeddings/dx-sheet${n}.xlsx`, 'rId1');
  }
  const dir = owner.slice(0, owner.lastIndexOf('/') + 1);
  const relId = `rIdDxChart${n}`;
  await pkg.addRelationship(
    owner,
    `${REL}/chart`,
    path.startsWith(dir) ? path.slice(dir.length) : '/' + path,
    relId
  );
  return { relId, src: defer(ctx, chartProducer(pkg, path, theme)) };
}

/** The XML of the chart part `relId` of `owner`, or null when the relationship is not a chart. */
export async function chartXmlOf(pkg: DocxPackage, owner: string, relId: string): Promise<string | null> {
  const rel = (await pkg.rels(owner)).find(r => r.id === relId && r.type.endsWith('/chart'));
  return rel && !rel.external ? pkg.text(pkg.resolveTarget(owner, rel.target)) : null;
}

/** A key per body picture or chart relationship, equal for equal picture bytes, for comparing versions. */
export async function pictureKeysOf(pkg: DocxPackage): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const main = pkg.mainPart;
  for (const r of await pkg.rels(main)) {
    if (r.external) continue;
    const path = pkg.resolveTarget(main, r.target);
    const sum = r.type.endsWith('/image') ? await pkg.checksum(path) : null;
    out.set(r.id, sum ? `img:${sum.size}:${sum.crc.toString(16)}` : `part:${path}`);
  }
  return out;
}

/** A body picture of a package with its file name, or null when the relationship is not one. */
export async function bodyPicture(
  pkg: DocxPackage,
  relId: string
): Promise<{ blob: Blob; name: string } | null> {
  const main = pkg.mainPart;
  const rel = (await pkg.rels(main)).find(
    r => r.id === relId && !r.external && r.type.endsWith('/image')
  );
  if (!rel) return null;
  const path = pkg.resolveTarget(main, rel.target);
  const type = IMAGE_TYPES[(path.split('.').pop() ?? '').toLowerCase()];
  const blob = type ? await pkg.blob(path, type) : null;
  return blob ? { blob, name: path.slice(path.lastIndexOf('/') + 1) } : null;
}
