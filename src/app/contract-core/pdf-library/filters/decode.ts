/**
 * Undoes a stream's filters. `decodeStream` is synchronous (for callers that cannot await);
 * `decodeStreamAsync` uses the native Flate decoder. Image codecs (DCT, JPX, JBIG2, CCITT) are
 * left encoded: the bytes come back as stored from the first of those filters on.
 */
import { PdfLimitError } from '../errors';
import { PDF_LIMITS } from '../constants/limits.constants';
import { PdfArray, PdfDict, PdfName, PdfNumber, PdfStream, type PdfObject } from '../objects';
import { ascii85Decode, asciiHexDecode, lzwDecode, runLengthDecode, unpredict } from './codecs';
import { inflate } from './flate';
import { inflateSync } from './inflate';
import type { FilterStep } from '../models/filters-filter-step.model';

const ALIASES: Readonly<Record<string, string>> = {
  Fl: 'FlateDecode',
  LZW: 'LZWDecode',
  AHx: 'ASCIIHexDecode',
  A85: 'ASCII85Decode',
  RL: 'RunLengthDecode',
  DCT: 'DCTDecode',
  CCF: 'CCITTFaxDecode',
};
/** The stream's filters with their parameters, abbreviations expanded. */
export function streamFilters(stream: PdfStream): FilterStep[] {
  const dict = stream.dict;
  const filter = dict.lookup('Filter');
  const params = dict.lookup('DecodeParms') ?? dict.lookup('DP');
  const names: PdfObject[] = filter instanceof PdfArray ? filter.asArray() : filter ? [filter] : [];
  if (names.length > PDF_LIMITS.maxFilters)
    throw new PdfLimitError(`More than ${PDF_LIMITS.maxFilters} filters on a stream`);
  return names.map((item, i) => {
    const name = dict.resolver.lookup(item);
    const param = params instanceof PdfArray ? params.lookup(i) : params;
    const text = name instanceof PdfName ? name.value : '';
    return { name: ALIASES[text] ?? text, params: param instanceof PdfDict ? param : undefined };
  });
}

function predictorOf(params: PdfDict | undefined) {
  const read = (key: string, fallback: number) => {
    const value = params?.lookup(key);
    return value instanceof PdfNumber ? value.value : fallback;
  };
  return {
    predictor: read('Predictor', 1),
    colors: read('Colors', 1),
    bitsPerComponent: read('BitsPerComponent', 8),
    columns: read('Columns', 1),
  };
}

function applyOther(
  name: string,
  data: Uint8Array,
  params: PdfDict | undefined,
  cap: number
): Uint8Array | null {
  switch (name) {
    case 'ASCIIHexDecode':
      return asciiHexDecode(data, cap);
    case 'ASCII85Decode':
      return ascii85Decode(data, cap);
    case 'RunLengthDecode':
      return runLengthDecode(data, cap);
    case 'LZWDecode': {
      const early = params?.lookup('EarlyChange');
      return unpredict(
        lzwDecode(data, cap, early instanceof PdfNumber ? early.value : 1),
        predictorOf(params)
      );
    }
    case 'Crypt':
      return data;
    default:
      return null;
  }
}

/** The stream's bytes with its filters undone (synchronously). */
export function decodeStream(
  stream: PdfStream,
  cap: number = PDF_LIMITS.maxDecodedStreamBytes
): Uint8Array {
  if (stream.plainContents) return stream.plainContents;
  let data = stream.contents;
  for (const { name, params } of streamFilters(stream)) {
    if (name === 'FlateDecode') {
      data = unpredict(inflateSync(data, cap), predictorOf(params));
      continue;
    }
    const next = applyOther(name, data, params, cap);
    if (next === null) return data;
    data = next;
  }
  return data;
}

/** The stream's bytes with its filters undone, Flate through the native decoder. */
export async function decodeStreamAsync(
  stream: PdfStream,
  cap: number = PDF_LIMITS.maxDecodedStreamBytes
): Promise<Uint8Array> {
  if (stream.plainContents) return stream.plainContents;
  let data = stream.contents;
  for (const { name, params } of streamFilters(stream)) {
    if (name === 'FlateDecode') {
      data = unpredict(await inflate(data, cap), predictorOf(params));
      continue;
    }
    const next = applyOther(name, data, params, cap);
    if (next === null) return data;
    data = next;
  }
  return data;
}
