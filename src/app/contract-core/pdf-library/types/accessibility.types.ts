import type { AccessibilityRule, FindingSeverity } from '../enums/accessibility-rule.enum';
import type { StructureType } from '../enums/structure-type.enum';

/** What an element says about itself beyond its type. */
export interface ElementOptions {
  /** BCP 47 language when it differs from the document's (an Arabic run in an English contract). */
  lang?: string;
  /** Text alternative of a figure. */
  alt?: string;
  /** The text a run stands for, when its glyphs do not read as it (shaped Arabic, ligatures). */
  actualText?: string;
  /** Header cells: Row, Column or Both. */
  scope?: string;
  /** A title for the element (a section name). */
  title?: string;
}

export interface StructureOptions {
  /** BCP 47 language of the document, such as ar or en-US. */
  lang: string;
  /** Document title; viewers are told to show it instead of the file name. */
  title?: string;
}

/** A node of the structure being built. */
export interface StructureNode {
  readonly type: StructureType;
  readonly options: ElementOptions;
}

export interface AccessibilityFinding {
  rule: AccessibilityRule;
  severity: FindingSeverity;
  message: string;
  /** 0-based page, when the finding is about one page. */
  page?: number;
}

export interface AccessibilityReport {
  /** Rules checked, each with whether the document passes it. */
  rules: { rule: AccessibilityRule; passed: boolean }[];
  findings: AccessibilityFinding[];
  /** True when no rule failed with an error. Not a PDF/UA conformance claim. */
  passed: boolean;
}
