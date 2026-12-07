/**
 * Expands PackBits data (the run-length coding of TIFF) to exactly `size` bytes; whatever the data
 * leaves short stays zero, and data past `size` is ignored. One pass over the input.
 */
export function unpackBits(source: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let read = 0;
  let write = 0;
  while (read < source.length && write < size) {
    const control = (source[read++] << 24) >> 24;
    if (control >= 0) {
      const count = Math.min(control + 1, source.length - read, size - write);
      out.set(source.subarray(read, read + count), write);
      read += control + 1;
      write += count;
    } else if (control !== -128) {
      const count = Math.min(1 - control, size - write);
      out.fill(source[read++] ?? 0, write, write + count);
      write += count;
    }
  }
  return out;
}
