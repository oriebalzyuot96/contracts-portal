import { StoryKind, StoryWriter, WriterHost } from './body';
import { esc } from './common';
import { numberingXml } from './lists';
import { CT, NS, Output, Rels, XML_HEAD } from './parts';
import { anchorBox, anchorXml, inlineXml, pictureGraphic, placeholderBitmap } from './drawing-xml';
import { DocImportWarning } from './import-warning.enum';
import { DocPicture, readBlip, readPicture } from './picture';
import { DocModel } from './reader';
import { sectPrXml } from './sep';
import { ShapeWriter } from './shape-writer';
import { readDrawings } from './shapes';
import { PendingPictureKind } from './shapes.enum';
import { stylesXml } from './styles-xml';
import { PendingPicture } from './write.types';

const HEADER_KINDS: [number, 'header' | 'footer', string][] = [
  [0, 'header', 'even'],
  [1, 'header', 'default'],
  [2, 'footer', 'even'],
  [3, 'footer', 'default'],
  [4, 'header', 'first'],
  [5, 'footer', 'first'],
];

/**
 * Writes the parts of the .docx for a read document; returns path -> content. What could not be
 * carried over exactly is added to `warnings`.
 */
export async function writeDocx(
  m: DocModel,
  warnings = new Set<DocImportWarning>()
): Promise<Map<string, string | Uint8Array>> {
  const out = new Output();
  const pending: PendingPicture[] = [];
  const warn = (w: DocImportWarning) => warnings.add(w);
  let shapeId = 0;
  const drawings = readDrawings(m.fib, m.table);
  const token = () => `\u0001PIC${pending.length}\u0001`;
  const markers = new Map<number, string[]>();
  const addMarker = (cp: number, xml: string, first = false) => {
    const list = markers.get(cp) ?? [];
    if (first) list.unshift(xml);
    else list.push(xml);
    markers.set(cp, list);
  };
  m.bookmarks.forEach((b, i) => {
    addMarker(b.start, `<w:bookmarkStart w:id="${i}" w:name="${esc(b.name)}"/>`);
    addMarker(b.end, `<w:bookmarkEnd w:id="${i}"/>`, true);
  });
  const commentIds = new Map<number, number>();
  m.comments.forEach((c, i) => {
    commentIds.set(c.ref, i);
    const [start, end] = c.range ?? [c.ref, c.ref];
    addMarker(start, `<w:commentRangeStart w:id="${i}"/>`);
    addMarker(end, `<w:commentRangeEnd w:id="${i}"/>`);
  });
  const lastSection = m.sections.length - 1;
  const sectionIndex = new Map<number, number>();
  m.sections.forEach((s, i) => {
    if (!sectionIndex.has(s.cpEnd)) sectionIndex.set(s.cpEnd, i);
  });
  let revision = 0;
  const host: WriterHost = {
    model: m,
    markers,
    footnoteIds: new Map(m.footnotes.refs.map((cp, i) => [cp, i + 1])),
    endnoteIds: new Map(m.endnotes.refs.map((cp, i) => [cp, i + 1])),
    commentIds,
    sectionEnds: new Set(m.sections.slice(0, lastSection).map(s => s.cpEnd)),
    sectionAt: cp => {
      const i = sectionIndex.get(cp + 1) ?? -1;
      return i >= 0 && i < lastSection ? sectPrXml(m.sections[i], headerRefs[i] ?? '') : null;
    },
    picture: (location, rels) => {
      const t = token();
      pending.push({ kind: PendingPictureKind.Inline, token: t, location, rels });
      return t;
    },
    shape: (cp, rels, special) => shapes.shape(cp, rels, special),
    warn,
    nextRevision: () => ++revision,
  };
  const shapes = new ShapeWriter({
    model: m,
    drawings,
    story: (kind, rels, start, end) => story(kind, rels, start, end),
    floatingPicture: (fspa, pib, rels) => {
      const t = token();
      pending.push({ kind: PendingPictureKind.Floating, token: t, fspa, pib, rels });
      return t;
    },
    nextShapeId: () => ++shapeId,
    warn,
  });
  const story = (kind: StoryKind, rels: Rels, start: number, end: number) => {
    const xml = new StoryWriter(host, rels, kind).blocks(start, end);
    return xml.includes('<w:p') ? xml : xml + '<w:p/>';
  };
  const parts: { path: string; ct: string; xml: string; rels: Rels }[] = [];
  const docRels = new Rels('word/document.xml');

  // Headers and footers: six stories per section after the six note separators.
  let headerCount = 0;
  const headerRefs: string[] = m.sections.map((_, s) => {
    let refs = '';
    for (const [k, tag, type] of HEADER_KINDS) {
      const i = 6 + s * 6 + k;
      const start = m.hdd[i];
      const end = m.hdd[i + 1];
      if (start === undefined || end === undefined || end <= start) continue;
      if (type === 'even' && !m.facingPages) continue;
      const path = `word/${tag}${++headerCount}.xml`;
      const rels = new Rels(path);
      const root = tag === 'header' ? 'hdr' : 'ftr';
      // Each story ends with an extra paragraph mark that is not part of it.
      parts.push({
        path,
        ct: `${CT}${tag}+xml`,
        xml: `<w:${root} ${NS}>${story(StoryKind.Header, rels, start, end - 1)}</w:${root}>`,
        rels,
      });
      const id = docRels.add(tag, path.slice(5));
      refs += `<w:${tag}Reference w:type="${type}" r:id="${id}"/>`;
    }
    return refs;
  });

  const body = story(StoryKind.Main, docRels, 0, m.fib.ccpText) + shapes.unplaced(docRels);
  const finalSect = sectPrXml(m.sections[lastSection], headerRefs[lastSection] ?? '');
  parts.push({
    path: 'word/document.xml',
    ct: `${CT}document.main+xml`,
    xml: `<w:document ${NS}><w:body>${body}<w:sectPr>${finalSect}</w:sectPr></w:body></w:document>`,
    rels: docRels,
  });

  for (const kind of [StoryKind.Footnote, StoryKind.Endnote]) {
    const notes = kind === 'footnote' ? m.footnotes : m.endnotes;
    if (!notes.refs.length) continue;
    const path = `word/${kind}s.xml`;
    const rels = new Rels(path);
    let xml = `<w:${kind} w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:${kind}>`;
    xml += `<w:${kind} w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:${kind}>`;
    notes.stories.forEach(
      ([s, e], i) => (xml += `<w:${kind} w:id="${i + 1}">${story(kind, rels, s, e)}</w:${kind}>`)
    );
    parts.push({
      path,
      ct: `${CT}${kind}s+xml`,
      xml: `<w:${kind}s ${NS}>${xml}</w:${kind}s>`,
      rels,
    });
    docRels.add(`${kind}s`, `${kind}s.xml`);
  }

  if (m.comments.length) {
    const rels = new Rels('word/comments.xml');
    const xml = m.comments
      .map(
        (c, i) =>
          `<w:comment w:id="${i}" w:author="${esc(c.author || 'Unknown')}" w:initials="${esc(c.initials)}"${c.date ? ` w:date="${c.date}"` : ''}>${story(StoryKind.Comment, rels, c.story[0], c.story[1])}</w:comment>`
      )
      .join('');
    parts.push({
      path: 'word/comments.xml',
      ct: `${CT}comments+xml`,
      xml: `<w:comments ${NS}>${xml}</w:comments>`,
      rels,
    });
    docRels.add('comments', 'comments.xml');
  }

  parts.push({
    path: 'word/styles.xml',
    ct: `${CT}styles+xml`,
    xml: stylesXml(m, NS),
    rels: new Rels('word/styles.xml'),
  });
  docRels.add('styles', 'styles.xml');
  const numbering = numberingXml(m.lists, m.fonts, NS);
  if (numbering) {
    parts.push({
      path: 'word/numbering.xml',
      ct: `${CT}numbering+xml`,
      xml: numbering,
      rels: new Rels('word/numbering.xml'),
    });
    docRels.add('numbering', 'numbering.xml');
  }
  const settings = `<w:settings ${NS}><w:defaultTabStop w:val="${m.defaultTab || 720}"/>${m.facingPages ? '<w:evenAndOddHeaders/>' : ''}</w:settings>`;
  parts.push({
    path: 'word/settings.xml',
    ct: `${CT}settings+xml`,
    xml: settings,
    rels: new Rels('word/settings.xml'),
  });
  docRels.add('settings', 'settings.xml');

  // Pictures are read last: metafiles may need inflating, which is asynchronous.
  const drawn = new Map<string, string>();
  for (const p of pending) {
    const id = ++shapeId;
    if (p.kind === PendingPictureKind.Inline) {
      const pic = m.data ? await readPicture(m.data, m.word, p.location) : null;
      drawn.set(p.token, drawing(pic, out, p.rels, id, warn));
      continue;
    }
    const at = drawings.blips[p.pib - 1];
    const blip =
      at === undefined ? null : await readBlip(m.table, m.word, at, at + 8 + m.table.u32(at + 4));
    if (!blip?.bytes) warn(DocImportWarning.PictureNotConverted);
    const media = blip?.bytes
      ? out.addMedia(blip.bytes, blip.ext, blip.contentType)
      : out.addMedia(placeholderBitmap(), 'bmp', 'image/bmp');
    const box = anchorBox(p.fspa);
    const name = `Picture ${id}`;
    drawn.set(
      p.token,
      anchorXml(
        p.fspa,
        id,
        name,
        pictureGraphic(p.rels.add('image', media), id, name, box.cx, box.cy)
      )
    );
  }
  for (const part of parts) {
    const xml = pending.length
      ? part.xml.replace(/\u0001PIC\d+\u0001/g, t => drawn.get(t) ?? '')
      : part.xml;
    out.part(part.path, part.ct, xml);
    out.rels(part.rels);
  }
  out.files.set(
    '_rels/.rels',
    `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
  );
  out.files.set('[Content_Types].xml', out.contentTypes());
  return out.files;
}

/** An inline picture; formats the converter cannot carry become a grey placeholder of the same size. */
function drawing(
  pic: DocPicture | null,
  out: Output,
  rels: Rels,
  id: number,
  warn: (w: DocImportWarning) => void
): string {
  if (!pic?.bytes) warn(DocImportWarning.PictureNotConverted);
  const media = pic?.bytes
    ? out.addMedia(pic.bytes, pic.ext, pic.contentType)
    : out.addMedia(placeholderBitmap(), 'bmp', 'image/bmp');
  const name = pic?.bytes ? `Picture ${id}` : `Picture ${id} (not converted)`;
  return inlineXml(rels.add('image', media), id, name, pic?.width ?? 1440, pic?.height ?? 1440);
}
