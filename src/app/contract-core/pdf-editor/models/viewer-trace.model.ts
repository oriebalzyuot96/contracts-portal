import type { PdfTraceKind } from '../enums/viewer-trace-kind.enum';

export type PdfTraceData = Record<string, number | string | boolean | null>;

export interface PdfTraceEvent {
  /** Milliseconds since the trace started. */
  at: number;
  kind: PdfTraceKind;
  data: PdfTraceData;
}

/** Where the viewer reports what it does; `enabled` lets it skip measuring when nobody listens. */
export interface PdfTraceSink {
  readonly enabled: boolean;
  record(kind: PdfTraceKind, data?: PdfTraceData): void;
}

export interface PdfTraceDevice {
  device: string;
  system: string;
  browser: string;
}

export interface PdfTraceHeader extends PdfTraceDevice {
  viewport: string;
  visualScale: number;
  devicePixelRatio: number;
  pages: number;
}
