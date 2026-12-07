import type { DocxDocument } from './document';
import { walkParagraphs } from './model';
import { CompareMedia } from './compare.types';

/** Pictures and charts of both documents, with old pictures that differ copied into the current package. */
export async function compareMedia(old: DocxDocument, cur: DocxDocument): Promise<CompareMedia> {
  const [oldKeys, curKeys] = await Promise.all([old.pictureKeys(), cur.pictureKeys()]);
  const curSrc = new Map<string, string | null>();
  for (const p of walkParagraphs(cur.body))
    for (const i of p.inlines) if (i.kind === 'image') curSrc.set(i.relId, i.src);
  const byKey = new Map<string, { relId: string; src: string | null }>();
  for (const [relId, key] of curKeys)
    if (!byKey.has(key)) byKey.set(key, { relId, src: curSrc.get(relId) ?? null });
  const adopted = new Map<string, { relId: string; src: string | null } | null>();
  for (const p of walkParagraphs(old.body)) {
    for (const i of p.inlines) {
      if (i.kind !== 'image' || !i.relId || adopted.has(i.relId)) continue;
      const same = byKey.get(oldKeys.get(i.relId) ?? '');
      adopted.set(i.relId, same ?? (await cur.adoptPicture(old, i.relId).catch(() => null)));
    }
  }
  return {
    oldKey: id => oldKeys.get(id) ?? `rel:${id}`,
    curKey: id => curKeys.get(id) ?? `rel:${id}`,
    adopt: id => adopted.get(id) ?? null,
  };
}
