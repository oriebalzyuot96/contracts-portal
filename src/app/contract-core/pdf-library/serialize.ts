import type { PdfObject, PdfSink } from './types/objects.types';
import { latin1 } from './text-encoding';

class StringSink implements PdfSink {
  text = '';
  ascii(text: string): void {
    this.text += text;
  }
  bytes(data: Uint8Array): void {
    this.text += latin1(data);
  }
}

/** The object in PDF syntax, bytes as characters. */
export function serialize(object: PdfObject): string {
  const sink = new StringSink();
  object.write(sink);
  return sink.text;
}
