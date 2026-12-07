import { readCompoundFile } from '../cfb/cfb';
import { DocxError, DocxErrorReason } from '../errors';
import { loadZip } from '../zip';
import { Bytes } from './bytes';
import { DocConversion } from './convert.types';
import { readFib } from './fib';
import { DocImportWarning } from './import-warning.enum';
import { readModel } from './reader';
import { writeDocx } from './write';

/** The first Word 97 file format version; earlier ones (Word 6 and 95) are laid out differently. */
const WORD_97 = 0xc1;

/**
 * Converts a Word 97-2003 binary document ([MS-DOC] inside [MS-CFB]) into a .docx package, the way
 * Word's "Convert" does: the result opens and saves as an ordinary .docx.
 */
export async function convertDoc(data: Uint8Array): Promise<Uint8Array> {
  return (await convertDocument(data)).bytes;
}

/** Converts a .doc as convertDoc does, and says what the conversion could not carry over exactly. */
export async function convertDocument(data: Uint8Array): Promise<DocConversion> {
  let cfb;
  try {
    cfb = readCompoundFile(data);
  } catch {
    throw new DocxError(DocxErrorReason.NotWord);
  }
  // Password-protected .docx files are compound files with an encrypted package inside.
  if (cfb.stream('EncryptedPackage') || cfb.stream('EncryptionInfo'))
    throw new DocxError(DocxErrorReason.Protected);
  const wordStream = cfb.stream('WordDocument');
  if (!wordStream) throw new DocxError(DocxErrorReason.NotWord);
  const word = new Bytes(wordStream);
  const fib = readFib(word);
  if (!fib) throw new DocxError(DocxErrorReason.NotWord);
  if (fib.nFib < WORD_97) throw new DocxError(DocxErrorReason.DocTooOld);
  if (fib.encrypted || fib.obfuscated) throw new DocxError(DocxErrorReason.DocEncrypted);
  const tableStream = cfb.stream(fib.tableName);
  if (!tableStream) throw new DocxError(DocxErrorReason.NotWord);
  const dataStream = cfb.stream('Data');
  const model = readModel(
    fib,
    word,
    new Bytes(tableStream),
    dataStream ? new Bytes(dataStream) : null
  );
  const warnings = new Set<DocImportWarning>();
  if (cfb.paths().some(p => /^Macros\//i.test(p))) warnings.add(DocImportWarning.MacrosDropped);
  const files = await writeDocx(model, warnings);
  const zip = new (await loadZip())();
  for (const [path, content] of files) zip.file(path, content);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
  return { bytes, warnings: [...warnings] };
}
