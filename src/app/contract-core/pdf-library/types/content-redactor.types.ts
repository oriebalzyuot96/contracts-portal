import type { PdfContext } from '../context';
import type { PdfDict, PdfName, PdfRef } from '../objects';
import type { Rect } from '../page';
import type { ContentOp } from './content-lexer.types';
import type { RedactionPlan } from '../content/redact-plan';
import type { RedactionReport, RedactOptions } from './content-redact.types';

export interface Unit {
  readonly resources: PdfDict | undefined;
  /** The unit's own copy of its resources, made on the first change. */
  ownResources(): PdfDict;
  readonly isPage: boolean;
}

export interface MarkedEntry {
  readonly op: ContentOp;
  readonly properties: PdfDict | undefined;
  readonly propertiesName: string | undefined;
  readonly mcid: number | undefined;
  total: number;
  removed: number;
}

export interface UnitResult {
  readonly unit: Unit;
  ops: ContentOp[];
  readonly entries: MarkedEntry[];
  readonly changed: boolean;
}

export interface ImageHost {
  readonly context: PdfContext;
  readonly rects: readonly Rect[];
  readonly options: RedactOptions;
  readonly report: RedactionReport;
  readonly plan: RedactionPlan;
  /** Adds an XObject to the unit's own resources under a fresh name. */
  addXObject(prefix: string, ref: PdfRef): PdfName;
  readonly colorSpaces: PdfDict | undefined;
}
