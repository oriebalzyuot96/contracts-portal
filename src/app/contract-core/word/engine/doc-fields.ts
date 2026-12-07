import { DocProps, propValue } from './core-props';
import type { TextCounts } from './doc-counts';

/** Document fields the Insert Field dialog offers, by the field code each writes. */
export enum DocField {
  Page = 'PAGE',
  PageCount = 'NUMPAGES',
  SectionPages = 'SECTIONPAGES',
  Title = 'TITLE',
  Author = 'AUTHOR',
  Subject = 'SUBJECT',
  Keywords = 'KEYWORDS',
  Comments = 'COMMENTS',
  FileName = 'FILENAME',
  Property = 'DOCPROPERTY',
  NumWords = 'NUMWORDS',
  NumChars = 'NUMCHARS',
}

/** The field code that inserts `kind`; a document property carries the property's name. */
export function docFieldCode(kind: DocField, name = ''): string {
  return kind === DocField.Property ? `${kind} "${name.replace(/"/g, '')}"` : kind;
}

/** The text of a field that reads the document's properties, or null for any other field code. */
export function documentFieldText(
  code: string,
  title: string,
  props: DocProps,
  fileName: string,
  counts?: () => TextCounts
): string | null {
  const m = /^\s*(\w+)\s*(?:"([^"]*)"|(\S+))?/.exec(code);
  if (!m) return null;
  switch (m[1].toUpperCase()) {
    case DocField.Title:
      return title;
    case DocField.Author:
      return props.author;
    case DocField.Subject:
      return props.subject;
    case DocField.Keywords:
      return props.keywords;
    case DocField.Comments:
      return props.comments;
    case DocField.FileName:
      return fileName;
    case DocField.Property:
      return propValue(title, props, m[2] ?? m[3] ?? '') ?? '';
    case DocField.NumWords:
      return counts ? String(counts().words) : null;
    case DocField.NumChars:
      return counts ? String(counts().chars) : null;
    default:
      return null;
  }
}
