/** The non-Flate decoders a reader meets in the wild, and the PNG/TIFF predictors. All capped at `cap` bytes. */
import { PdfLimitError } from '../errors';
import type { PredictorParams } from '../models/filters-predictor-params.model';

function capped(length: number, cap: number): void {
  if (length > cap) throw new PdfLimitError(`Decoded stream exceeds ${cap} bytes`);
}

const isSpace = (c: number) =>
  c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00;

function hexValue(c: number): number {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x37;
  if (c >= 0x61 && c <= 0x66) return c - 0x57;
  return -1;
}

export function asciiHexDecode(data: Uint8Array, cap: number): Uint8Array {
  capped(data.length >> 1, cap);
  const out = new Uint8Array((data.length >> 1) + 1);
  let length = 0;
  let high = -1;
  for (const c of data) {
    if (c === 0x3e) break;
    const v = hexValue(c);
    if (v < 0) continue;
    if (high < 0) high = v;
    else {
      out[length++] = (high << 4) | v;
      high = -1;
    }
  }
  if (high >= 0) out[length++] = high << 4;
  return out.subarray(0, length);
}

export function ascii85Decode(data: Uint8Array, cap: number): Uint8Array {
  const out = new Uint8Array(Math.min(cap, Math.ceil((data.length * 4) / 5) + 4) + 4);
  let length = 0;
  const group = [0, 0, 0, 0, 0];
  let count = 0;
  let i = 0;
  if (data[0] === 0x3c && data[1] === 0x7e) i = 2;
  const emit = (value: number, bytes: number) => {
    capped(length + bytes, cap);
    for (let b = 0; b < bytes; b++) out[length++] = (value >>> (24 - b * 8)) & 0xff;
  };
  for (; i < data.length; i++) {
    const c = data[i];
    if (c === 0x7e) break;
    if (isSpace(c)) continue;
    if (c === 0x7a && count === 0) {
      emit(0, 4);
      continue;
    }
    if (c < 0x21 || c > 0x75) continue;
    group[count++] = c - 0x21;
    if (count === 5) {
      emit(
        ((((group[0] * 85 + group[1]) * 85 + group[2]) * 85 + group[3]) * 85 + group[4]) >>> 0,
        4
      );
      count = 0;
    }
  }
  if (count > 1) {
    for (let k = count; k < 5; k++) group[k] = 84;
    emit(
      ((((group[0] * 85 + group[1]) * 85 + group[2]) * 85 + group[3]) * 85 + group[4]) >>> 0,
      count - 1
    );
  }
  return out.subarray(0, length);
}

export function runLengthDecode(data: Uint8Array, cap: number): Uint8Array {
  let out = new Uint8Array(Math.min(cap, data.length * 2 + 16));
  let length = 0;
  const grow = (extra: number) => {
    capped(length + extra, cap);
    if (length + extra <= out.length) return;
    const next = new Uint8Array(Math.min(cap, Math.max(out.length * 2, length + extra)));
    next.set(out.subarray(0, length));
    out = next;
  };
  for (let i = 0; i < data.length; ) {
    const n = data[i++];
    if (n === 128) break;
    if (n < 128) {
      const count = Math.min(n + 1, data.length - i);
      grow(count);
      out.set(data.subarray(i, i + count), length);
      length += count;
      i += count;
    } else {
      const count = 257 - n;
      if (i >= data.length) break;
      grow(count);
      out.fill(data[i++], length, length + count);
      length += count;
    }
  }
  return out.subarray(0, length);
}

export function lzwDecode(data: Uint8Array, cap: number, earlyChange = 1): Uint8Array {
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const lengths = new Uint16Array(4096);
  for (let i = 0; i < 256; i++) {
    prefix[i] = -1;
    suffix[i] = i;
    lengths[i] = 1;
  }
  let out = new Uint8Array(Math.min(cap, data.length * 3 + 16));
  let length = 0;
  let next = 258;
  let width = 9;
  let previous = -1;
  let bitBuffer = 0;
  let bitCount = 0;
  let pos = 0;
  const stack = new Uint8Array(4096);
  const ensure = (extra: number) => {
    capped(length + extra, cap);
    if (length + extra <= out.length) return;
    const grown = new Uint8Array(Math.min(cap, Math.max(out.length * 2, length + extra)));
    grown.set(out.subarray(0, length));
    out = grown;
  };
  for (;;) {
    while (bitCount < width && pos < data.length) {
      bitBuffer = ((bitBuffer << 8) | data[pos++]) >>> 0;
      bitCount += 8;
    }
    if (bitCount < width) break;
    const code = (bitBuffer >>> (bitCount - width)) & ((1 << width) - 1);
    bitCount -= width;
    if (code === 256) {
      next = 258;
      width = 9;
      previous = -1;
      continue;
    }
    if (code === 257) break;
    let firstOfEntry: number;
    if (code < next && (code < 256 || lengths[code] > 0)) {
      let depth = 0;
      for (let c = code; c >= 0; c = prefix[c]) stack[depth++] = suffix[c];
      firstOfEntry = stack[depth - 1];
      ensure(depth);
      for (let k = depth - 1; k >= 0; k--) out[length++] = stack[k];
    } else if (code === next && previous >= 0) {
      let depth = 0;
      for (let c = previous; c >= 0; c = prefix[c]) stack[depth++] = suffix[c];
      firstOfEntry = stack[depth - 1];
      ensure(depth + 1);
      for (let k = depth - 1; k >= 0; k--) out[length++] = stack[k];
      out[length++] = firstOfEntry;
    } else {
      break;
    }
    if (previous >= 0 && next < 4096) {
      prefix[next] = previous;
      suffix[next] = firstOfEntry;
      lengths[next] = lengths[previous] + 1;
      next++;
    }
    previous = code;
    if (next + earlyChange >= 1 << width && width < 12) width++;
  }
  return out.subarray(0, length);
}
/** Undoes a TIFF (2) or PNG (10-15) predictor. */
export function unpredict(data: Uint8Array, params: PredictorParams): Uint8Array {
  const { predictor, colors, bitsPerComponent, columns } = params;
  if (predictor <= 1) return data;
  const bytesPerPixel = Math.max(1, Math.ceil((colors * bitsPerComponent) / 8));
  const rowBytes = Math.ceil((columns * colors * bitsPerComponent) / 8);
  if (rowBytes <= 0) return data;
  if (predictor === 2) {
    const out = data.slice();
    if (bitsPerComponent !== 8) return out;
    for (let row = 0; row + rowBytes <= out.length; row += rowBytes) {
      for (let i = bytesPerPixel; i < rowBytes; i++)
        out[row + i] = (out[row + i] + out[row + i - bytesPerPixel]) & 0xff;
    }
    return out;
  }
  const rows = Math.floor(data.length / (rowBytes + 1));
  const out = new Uint8Array(rows * rowBytes);
  const zero = new Uint8Array(rowBytes);
  for (let r = 0; r < rows; r++) {
    const filter = data[r * (rowBytes + 1)];
    const src = data.subarray(r * (rowBytes + 1) + 1, (r + 1) * (rowBytes + 1));
    const dst = out.subarray(r * rowBytes, (r + 1) * rowBytes);
    const up = r ? out.subarray((r - 1) * rowBytes, r * rowBytes) : zero;
    unfilterRow(filter, src, dst, up, bytesPerPixel);
  }
  return out;
}

/** One PNG scanline filter undone into `dst`. */
export function unfilterRow(
  filter: number,
  src: Uint8Array,
  dst: Uint8Array,
  up: Uint8Array,
  bpp: number
): void {
  const n = dst.length;
  switch (filter) {
    case 1:
      for (let i = 0; i < n; i++) dst[i] = (src[i] + (i >= bpp ? dst[i - bpp] : 0)) & 0xff;
      break;
    case 2:
      for (let i = 0; i < n; i++) dst[i] = (src[i] + up[i]) & 0xff;
      break;
    case 3:
      for (let i = 0; i < n; i++)
        dst[i] = (src[i] + (((i >= bpp ? dst[i - bpp] : 0) + up[i]) >> 1)) & 0xff;
      break;
    case 4:
      for (let i = 0; i < n; i++) {
        const a = i >= bpp ? dst[i - bpp] : 0;
        const b = up[i];
        const c = i >= bpp ? up[i - bpp] : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        dst[i] = (src[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      break;
    default:
      dst.set(src.subarray(0, n));
  }
}
