import type { CompareChangeKind } from '../enums/compare-versions-compare-change-kind.enum';
import type { VersionComparison } from './compare-versions.types';

/** One of the two files in the report: its name and the date it carries (or none). */
export interface ReportVersion {
  readonly name: string;
  readonly date: string;
}

/** The report's words in the language of the screen; `{{n}}` style values are filled in already. */
export interface ReportTexts {
  readonly title: string;
  readonly earlier: string;
  readonly later: string;
  readonly made: string;
  readonly summary: string;
  readonly same: string;
  /** The summary lines, in order. */
  readonly counts: readonly string[];
  readonly notes: readonly string[];
  readonly changes: string;
  readonly removedMark: string;
  readonly addedMark: string;
  /** "Page {{n}}", filled in per page. */
  page(n: number): string;
  kind(kind: CompareChangeKind): string;
  /** The line saying more changes exist than are listed. */
  capped(listed: number): string;
}

export interface CompareReportInput {
  readonly comparison: VersionComparison;
  readonly earlier: ReportVersion;
  readonly later: ReportVersion;
  /** When the report is made, already formatted. */
  readonly made: string;
  readonly texts: ReportTexts;
  /** The report reads right to left (Arabic screen). */
  readonly rtl: boolean;
}

/** The embeddable fonts the report is written in. */
export interface ReportFonts {
  readonly regular: Uint8Array;
  readonly bold: Uint8Array;
}

/** An RGB colour of the report, each part from 0 to 1. */
export interface ReportColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}
