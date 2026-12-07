import { Note, NoteKind, NotePart, StoryPart } from './document.types';
import { loadMedia, MediaContext } from './document-media';
import { DocxPackage, Relationship } from './package';
import { ParseContext, parseBlocksSliced } from './parser';
import { TaskSlicer } from '../core/utils/schedule.util';
import { attr, childrenNamed } from './xml';

/** The headers and footers the main part points to, parsed as stories of their own. */
export async function loadHeaderParts(
  pkg: DocxPackage,
  media: MediaContext,
  rels: Relationship[]
): Promise<Map<string, StoryPart>> {
  const jobs = rels
    .filter(r => /\/(header|footer)$/.test(r.type))
    .map(async r => {
      const path = pkg.resolveTarget(pkg.mainPart, r.target);
      const part = await pkg.xml(path);
      if (!part) return null;
      const hctx: ParseContext = { media: await loadMedia(media, path), noteCount: { n: 0 } };
      const story: StoryPart = {
        id: r.id,
        kind: r.type.endsWith('/header') ? 'header' : 'footer',
        path,
        root: part,
        blocks: await parseBlocksSliced(part.documentElement, hctx, new TaskSlicer()),
        dirty: false,
        isNew: false,
      };
      return [r.id, story] as const;
    });
  const out = new Map<string, StoryPart>();
  for (const item of await Promise.all(jobs)) if (item) out.set(item[0], item[1]);
  return out;
}

/** The footnote and endnote parts with their notes, keyed fn:id and en:id. */
export async function loadNoteParts(
  pkg: DocxPackage,
  media: MediaContext,
  rels: Relationship[]
): Promise<{ parts: Partial<Record<NoteKind, NotePart>>; notes: Map<string, Note> }> {
  const parts: Partial<Record<NoteKind, NotePart>> = {};
  const slicer = new TaskSlicer();
  const jobs = [NoteKind.Footnote, NoteKind.Endnote].map(async kind => {
    const ofKind = new Map<string, Note>();
    const rel = rels.find(r => r.type.endsWith(`/${kind}s`));
    if (!rel) return ofKind;
    const path = pkg.resolveTarget(pkg.mainPart, rel.target);
    const root = await pkg.xml(path);
    if (!root) return ofKind;
    parts[kind] = { path, root, isNew: false, dirty: false };
    const ctx: ParseContext = { media: await loadMedia(media, path), noteCount: { n: 0 } };
    for (const el of childrenNamed(root.documentElement, kind)) {
      if (attr(el, 'type')) continue;
      if (slicer.due()) await slicer.next();
      const id = attr(el, 'id') ?? '';
      ofKind.set(`${kind === NoteKind.Footnote ? 'fn' : 'en'}:${id}`, {
        kind,
        id,
        blocks: await parseBlocksSliced(el, ctx, slicer),
      });
    }
    return ofKind;
  });
  // The parts load side by side, so their notes are joined in a fixed order: footnotes, then endnotes.
  const notes = new Map<string, Note>((await Promise.all(jobs)).flatMap(ofKind => [...ofKind]));
  return { parts, notes };
}
