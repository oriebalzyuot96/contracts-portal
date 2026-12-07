import type { DocumentProperties } from '@contract-core/pdf-library/interactive';
import { byteSizeText } from '../editor-port/byte-size.util';
import type { PropertiesForm, PropertyFact } from '../../types/document-properties.types';
import { YES_KEY, NO_KEY } from '../../constants/document-properties.constants';

const FORM_FIELDS: readonly (keyof PropertiesForm)[] = [
  'title',
  'author',
  'subject',
  'keywords',
  'creator',
  'producer',
];

export function formOf(properties: DocumentProperties): PropertiesForm {
  return {
    title: properties.title,
    author: properties.author,
    subject: properties.subject,
    keywords: properties.keywords,
    creator: properties.creator,
    producer: properties.producer,
  };
}

/** The fields whose text differs from the file's; null when nothing changed. */
export function changedFields(
  form: PropertiesForm,
  properties: DocumentProperties
): Partial<PropertiesForm> | null {
  const original = formOf(properties);
  const changed: Partial<Record<keyof PropertiesForm, string>> = {};
  for (const field of FORM_FIELDS) {
    if (form[field].trim() !== original[field].trim()) changed[field] = form[field].trim();
  }
  return Object.keys(changed).length ? changed : null;
}

function dateText(date: Date | undefined, lang: string): string | null {
  if (!date || Number.isNaN(date.getTime())) return null;
  const locale = lang.startsWith('ar') ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** The read-only facts shown under the fields. `size` is the file size in bytes. */
export function factsOf(
  properties: DocumentProperties,
  size: number,
  lang: string,
  translate: (key: string, params: { n: number }) => string
): PropertyFact[] {
  const answer = (id: string, labelKey: string, yes: boolean): PropertyFact => ({
    id,
    labelKey,
    value: null,
    answerKey: yes ? YES_KEY : NO_KEY,
  });
  const text = (id: string, labelKey: string, value: string | null): PropertyFact => ({
    id,
    labelKey,
    value,
    answerKey: null,
  });
  return [
    text('pages', 'PDF_EDITOR_PROPS_PAGES', String(properties.pageCount)),
    text('size', 'PDF_EDITOR_PROPS_SIZE', byteSizeText(size, translate)),
    text('version', 'PDF_EDITOR_PROPS_VERSION', properties.version),
    text('created', 'PDF_EDITOR_PROPS_CREATED', dateText(properties.creationDate, lang)),
    text('modified', 'PDF_EDITOR_PROPS_MODIFIED', dateText(properties.modificationDate, lang)),
    answer('signed', 'PDF_EDITOR_PROPS_SIGNED', properties.signed),
    answer('encrypted', 'PDF_EDITOR_PROPS_ENCRYPTED', properties.encrypted),
    answer('tagged', 'PDF_EDITOR_PROPS_TAGGED', properties.tagged),
    answer('javascript', 'PDF_EDITOR_PROPS_JAVASCRIPT', properties.hasJavaScript),
    text('attachments', 'PDF_EDITOR_PROPS_ATTACHMENTS', String(properties.attachments)),
  ];
}
