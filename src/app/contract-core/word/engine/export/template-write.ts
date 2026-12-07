/**
 * A .docx as a Word template (.dotx, or .dotm when it holds macros): the same package with the main
 * part's content type changed, which is all that tells Word to open it as a new document.
 */
import { loadZip } from '../zip';

const DOCX_MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const DOCM_MAIN = 'application/vnd.ms-word.document.macroEnabled.main+xml';
const DOTX_MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml';
const DOTM_MAIN = 'application/vnd.ms-word.template.macroEnabledTemplate.main+xml';
const DOTX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.template';
const DOTM_MIME = 'application/vnd.ms-word.template.macroEnabled.12';
const CT_PATH = '[Content_Types].xml';

export interface TemplateFile {
  blob: Blob;
  /** File extension: dotx, or dotm for a package with macros. */
  extension: 'dotx' | 'dotm';
}

export async function documentTemplate(docx: Blob): Promise<TemplateFile> {
  const zip = await (await loadZip()).loadAsync(await docx.arrayBuffer());
  const types = await zip.file(CT_PATH)?.async('string');
  if (!types) throw new Error('The document has no content types part');
  const macros = types.includes(DOCM_MAIN);
  const next = types.replace(macros ? DOCM_MAIN : DOCX_MAIN, macros ? DOTM_MAIN : DOTX_MAIN);
  if (next === types) throw new Error('The document has no main part to turn into a template');
  zip.file(CT_PATH, next);
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    mimeType: macros ? DOTM_MIME : DOTX_MIME,
  });
  return { blob, extension: macros ? 'dotm' : 'dotx' };
}
