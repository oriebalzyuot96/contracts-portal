import type { PageEdit } from './types/page-ops-page-edit.types';

const VERSION_PREFIX = 'PDF_EDITOR_VERSION_';

/** A whole-file rewrite's notice key, and the version name it leaves behind. */
const REPLACE_VERSIONS: Readonly<Record<string, string>> = {
  PDF_EDITOR_BATES_APPLIED: 'bates',
  PDF_EDITOR_LABELS_APPLIED: 'labels',
  PDF_EDITOR_TOC_APPLIED: 'toc',
  PDF_EDITOR_STAMPS_APPLIED: 'stamp',
  PDF_EDITOR_OPTIMIZE_DONE: 'optimize',
  PDF_EDITOR_VERSIONS_RESTORED: 'restore',
  PDF_EDITOR_REDACTION_APPLIED: 'redaction',
  PDF_EDITOR_A11Y_FIX_APPLIED: 'accessibility',
  PDF_EDITOR_A11Y_TAG_APPLIED: 'accessibility',
  PDF_EDITOR_A11Y_FIX_ALL_APPLIED: 'accessibility',
  PDF_EDITOR_PROPS_SAVED: 'metadata',
  PDF_EDITOR_PROPS_SENSITIVE_DONE: 'metadata',
};

/** The translation key of the version list's name for the document as it was before `edit`. */
export function versionLabelKey(edit: PageEdit): string {
  const name = edit.kind === 'replace' ? (REPLACE_VERSIONS[edit.label] ?? 'replace') : edit.kind;
  return VERSION_PREFIX + name;
}
