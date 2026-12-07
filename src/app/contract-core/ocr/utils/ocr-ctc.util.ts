import { ocrError } from '../constants/ocr-product.constants';
import { OcrTensor } from '../models/ocr-tensor.model';
import type { OcrDecodedChar } from '../models/ocr-decoded-char.model';

/**
 * Greedy CTC decoding of a [1, frames, classes] probability tensor. Class 0 is the blank; class
 * i (i >= 1) is `alphabet[i - 1]`, and the last class is a space. Repeated classes collapse and
 * blanks separate them. One pass over frames × classes.
 */
export function decodeCtc(output: OcrTensor, alphabet: readonly string[]): OcrDecodedChar[] {
  const frames = output.dims[1];
  const classes = output.dims[2];
  const data = output.data;
  const decoded: OcrDecodedChar[] = [];
  let previous = 0;
  let open = -1;
  for (let frame = 0; frame < frames; frame++) {
    const base = frame * classes;
    let best = 0;
    let bestValue = data[base];
    for (let c = 1; c < classes; c++) {
      if (data[base + c] > bestValue) {
        bestValue = data[base + c];
        best = c;
      }
    }
    if (best !== 0 && best === previous && open >= 0) {
      const last = decoded[open];
      decoded[open] = {
        char: last.char,
        confidence: Math.min(last.confidence, bestValue),
        from: last.from,
        to: (frame + 1) / frames,
      };
    } else if (best !== 0) {
      decoded.push({
        char: alphabet[best - 1] ?? ' ',
        confidence: bestValue,
        from: frame / frames,
        to: (frame + 1) / frames,
      });
      open = decoded.length - 1;
    }
    previous = best;
  }
  return decoded;
}

/** Reads the `character_dict` list out of a model's inference.yml and appends the trailing space class. */
export function parseAlphabet(yaml: string): string[] {
  const lines = yaml.split(/\r?\n/);
  const start = lines.findIndex((line) => /^\s*character_dict:\s*$/.test(line));
  if (start < 0) {
    throw new Error(ocrError('contract charset file is missing character_dict'));
  }
  const alphabet: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const match = /^\s*-\s?(.*)$/.exec(lines[i]);
    if (!match) {
      break;
    }
    alphabet.push(unquote(match[1]));
  }
  alphabet.push(' ');
  return alphabet;
}

function unquote(raw: string): string {
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    return JSON.parse(raw) as string;
  }
  return raw;
}
