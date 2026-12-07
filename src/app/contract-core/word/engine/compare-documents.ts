import type { DocxDocument } from './document';
import { walkParagraphs } from './model';
import { listRevisions } from './revisions';
import { compareBlocksAsync, CompareOptions } from './compare';
import { compareMedia } from './compare-media';
import { joinRuns } from './compare-format';

/** Share of the progress the comparison takes; writing the result takes the rest. */
const COMPARE_SHARE = 0.85;

export interface CompareDocumentsResult {
  data: Blob;
  /** Tracked changes the comparison made. */
  changes: number;
}

/**
 * Review > Compare on two files: `revised` becomes the result, its body holding the differences from
 * `original` as tracked changes (text, paragraphs, tables and formatting) by `author`. Accepting
 * them all gives the revised text and rejecting them all the original. `original` is only read;
 * `revised` is changed, so both should be documents opened for this and disposed after.
 */
export async function compareDocuments(
  original: DocxDocument,
  revised: DocxDocument,
  author: string,
  options: Pick<CompareOptions, 'onProgress' | 'signal'> = {}
): Promise<CompareDocumentsResult> {
  const media = await compareMedia(original, revised);
  revised.body = await compareBlocksAsync(original.body, revised.body, author, media, {
    formatting: true,
    signal: options.signal,
    onProgress: done => options.onProgress?.(done * COMPARE_SHARE),
  });
  for (const p of walkParagraphs(revised.body)) joinRuns(p);
  const changes = listRevisions(revised.body).filter(r => r.author === author).length;
  options.signal?.throwIfAborted();
  const data = await revised.save();
  options.onProgress?.(1);
  return { data, changes };
}
