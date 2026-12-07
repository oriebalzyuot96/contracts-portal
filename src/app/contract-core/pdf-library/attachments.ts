/** Files embedded in a document, listed in the catalog's EmbeddedFiles name tree (kept sorted). */
import type { PdfContext } from './context';
import type { AttachmentOptions } from './types/document.types';
import { PdfArray, PdfDict, PdfHexString, PdfString } from './objects';

export function attachFile(
  context: PdfContext,
  catalog: PdfDict,
  data: Uint8Array,
  name: string,
  options: AttachmentOptions = {}
): void {
  const stream = context.flateStream(data, {
    Type: 'EmbeddedFile',
    Subtype: options.mimeType,
    Params: {
      Size: data.length,
      CreationDate: options.creationDate ? PdfString.fromDate(options.creationDate) : undefined,
      ModDate: options.modificationDate ? PdfString.fromDate(options.modificationDate) : undefined,
    },
  });
  const spec = context.register(
    context.obj({
      Type: 'Filespec',
      F: PdfString.of(name),
      UF: PdfHexString.fromText(name),
      Desc: options.description ? PdfHexString.fromText(options.description) : undefined,
      EF: { F: context.register(stream) },
    })
  );
  const names = catalog.lookupMaybe('Names', PdfDict) ?? context.obj({});
  catalog.set('Names', names);
  const tree = names.lookupMaybe('EmbeddedFiles', PdfDict) ?? context.obj({});
  names.set('EmbeddedFiles', tree);
  const list = tree.lookupMaybe('Names', PdfArray) ?? context.obj([]);
  tree.set('Names', list);
  const items = list.asArray();
  let at = items.length;
  for (let i = 0; i + 1 < items.length; i += 2) {
    const existing = context.lookup(items[i]);
    if (
      (existing instanceof PdfString || existing instanceof PdfHexString) &&
      existing.decodeText() > name
    ) {
      at = i;
      break;
    }
  }
  list.insert(at, spec);
  list.insert(at, PdfHexString.fromText(name));
}
