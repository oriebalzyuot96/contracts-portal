import { DocxPackage } from './package';
import { attr, childrenNamed, make, parseXml, W14_NS, W_NS, XML_NS } from './xml';

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL_EX = 'http://schemas.microsoft.com/office/2011/relationships/commentsExtended';
const W15_NS = 'http://schemas.microsoft.com/office/word/2012/wordml';
const COMMENTS_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml';
const EXTENDED_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml';

export interface Comment {
  id: string;
  author: string;
  initials: string;
  date: string;
  text: string;
  /** Original w:comment, kept until the text changes so its formatting survives. */
  el: Element | null;
  paraId: string;
  parent: string | null;
  done: boolean;
  /** Changed in this session. Word keeps no such flag, so it is not saved. */
  edited?: boolean;
}

function textOf(c: Element): string {
  return childrenNamed(c, 'p')
    .map((p) => Array.from(p.getElementsByTagNameNS(W_NS, 't')).map((t) => t.textContent).join(''))
    .join('\n');
}

export function newParaId(): string {
  return Math.floor(Math.random() * 0x7fffffff).toString(16).toUpperCase().padStart(8, '0');
}

async function partPath(pkg: DocxPackage, suffix: string): Promise<string | null> {
  const rel = (await pkg.rels(pkg.mainPart)).find((r) => r.type.endsWith(suffix));
  return rel ? pkg.resolveTarget(pkg.mainPart, rel.target) : null;
}

export async function readComments(pkg: DocxPackage): Promise<Comment[]> {
  const path = await partPath(pkg, '/comments');
  const doc = path ? await pkg.xml(path) : null;
  if (!doc) return [];
  const list: Comment[] = childrenNamed(doc.documentElement, 'comment').map((c) => {
    const paragraphs = childrenNamed(c, 'p');
    const last = paragraphs[paragraphs.length - 1];
    return {
      id: attr(c, 'id') ?? '',
      author: attr(c, 'author') ?? '',
      initials: attr(c, 'initials') ?? '',
      date: attr(c, 'date') ?? '',
      text: textOf(c),
      el: c,
      paraId: last?.getAttributeNS(W14_NS, 'paraId') ?? '',
      parent: null,
      done: false,
    };
  });
  const exPath = await partPath(pkg, '/commentsExtended');
  const ex = exPath ? await pkg.xml(exPath) : null;
  if (ex) {
    const byPara = new Map(list.filter((c) => c.paraId).map((c) => [c.paraId, c]));
    for (const e of Array.from(ex.documentElement.getElementsByTagNameNS(W15_NS, 'commentEx'))) {
      const c = byPara.get(e.getAttributeNS(W15_NS, 'paraId') ?? '');
      if (!c) continue;
      c.done = e.getAttributeNS(W15_NS, 'done') === '1';
      c.parent = byPara.get(e.getAttributeNS(W15_NS, 'paraIdParent') ?? '')?.id ?? null;
    }
  }
  return list;
}

function build(c: Comment): Element {
  const el = make('comment', { id: c.id, author: c.author, date: c.date, initials: c.initials });
  const lines = c.text.split('\n');
  lines.forEach((line, i) => {
    const p = make('p');
    if (i === lines.length - 1) p.setAttributeNS(W14_NS, 'w14:paraId', c.paraId);
    const r = make('r');
    const t = make('t');
    t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    t.textContent = line;
    r.appendChild(t);
    p.appendChild(r);
    el.appendChild(p);
  });
  return el;
}

export async function writeComments(pkg: DocxPackage, comments: Comment[]) {
  const path = (await partPath(pkg, '/comments')) ?? (comments.length ? 'word/comments.xml' : null);
  if (!path) return;
  const isNew = !pkg.has(path);
  const doc = (await pkg.xml(path)) ?? parseXml(`<w:comments xmlns:w="${W_NS}" xmlns:w14="${W14_NS}"/>`);
  const root = doc.documentElement;
  const byId = new Map(comments.map((c) => [c.id, c]));
  while (root.firstChild) root.removeChild(root.firstChild);
  for (const c of byId.values()) {
    const el = c.el ?? build(c);
    if (!el.getAttributeNS(W_NS, 'id')) el.setAttributeNS(W_NS, 'w:id', c.id);
    root.appendChild(el.cloneNode(true));
  }
  pkg.writeXml(path, doc);
  if (isNew) {
    await pkg.addRelationship(pkg.mainPart, `${REL}/comments`, path.slice('word/'.length));
    await pkg.setContentType(path, COMMENTS_CT);
  }
  const threaded = comments.some((c) => c.parent || c.done);
  const exPath = (await partPath(pkg, '/commentsExtended')) ?? (threaded ? 'word/commentsExtended.xml' : null);
  if (!exPath) return;
  const exNew = !pkg.has(exPath);
  const ex = parseXml(`<w15:commentsEx xmlns:w15="${W15_NS}"/>`);
  const parents = new Map(comments.map((c) => [c.id, c.paraId]));
  for (const c of comments) {
    if (!c.paraId) continue;
    const e = ex.createElementNS(W15_NS, 'w15:commentEx');
    e.setAttributeNS(W15_NS, 'w15:paraId', c.paraId);
    if (c.parent && parents.get(c.parent)) e.setAttributeNS(W15_NS, 'w15:paraIdParent', parents.get(c.parent)!);
    e.setAttributeNS(W15_NS, 'w15:done', c.done ? '1' : '0');
    ex.documentElement.appendChild(e);
  }
  pkg.writeXml(exPath, ex);
  if (exNew) {
    await pkg.addRelationship(pkg.mainPart, REL_EX, exPath.slice('word/'.length));
    await pkg.setContentType(exPath, EXTENDED_CT);
  }
}
