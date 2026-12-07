/** Writing content stream operations back as bytes. */
import { PdfName, PdfStream, serialize } from '../objects';
import type { ContentOp } from '../types/content-lexer.types';

class ByteBuilder {
  #buffer = new Uint8Array(1024);
  length = 0;

  #ensure(extra: number): void {
    if (this.length + extra <= this.#buffer.length) return;
    let size = this.#buffer.length * 2;
    while (size < this.length + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.#buffer.subarray(0, this.length));
    this.#buffer = next;
  }

  ascii(text: string): void {
    this.#ensure(text.length);
    for (let i = 0; i < text.length; i++) this.#buffer[this.length++] = text.charCodeAt(i) & 0xff;
  }

  bytes(data: Uint8Array): void {
    this.#ensure(data.length);
    this.#buffer.set(data, this.length);
    this.length += data.length;
  }

  result(): Uint8Array {
    return this.#buffer.slice(0, this.length);
  }
}

/** Writes operations back as content stream bytes, one operation per line. */
export function serializeOps(ops: readonly ContentOp[]): Uint8Array {
  const out = new ByteBuilder();
  const sink = { ascii: (t: string) => out.ascii(t), bytes: (b: Uint8Array) => out.bytes(b) };
  for (const op of ops) {
    if (op.op === 'BI' && op.inline) {
      out.ascii('BI');
      for (const [key, value] of op.inline.dict.rawEntries()) {
        out.ascii(' ');
        PdfName.of(key).write(sink);
        out.ascii(' ');
        value.write(sink);
      }
      out.ascii(' ID ');
      out.bytes(op.inline.data);
      out.ascii('\nEI\n');
      continue;
    }
    for (const operand of op.operands) {
      if (operand instanceof PdfStream) continue;
      operand.write(sink);
      out.ascii(' ');
    }
    out.ascii(op.op);
    out.ascii('\n');
  }
  return out.result();
}

/** One operation as text (for tests and logs). */
export function opToString(op: ContentOp): string {
  return [...op.operands.map(o => serialize(o)), op.op].join(' ');
}
