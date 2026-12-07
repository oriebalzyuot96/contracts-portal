/** Partial field names: sanitising, the names a form already uses, and making new ones unique. */
import type { PdfDocument } from '../document';
import { PdfArray, PdfDict, PdfHexString, PdfString } from '../objects';
import { DuplicateNamePolicy } from '../enums/form-builder-duplicate-name-policy.enum';
import { FormBuilderErrorCode } from '../enums/form-builder-error-code.enum';
import { FormBuilderError } from './errors';
import { FORM_BUILDER_LIMITS } from '../constants/form-builder-3.constants';

/**
 * A partial name safe for /T: dots (the separator of qualified names) become underscores, control
 * and invisible formatting characters go, whitespace is collapsed and the length is capped. Empty
 * when nothing is left.
 */
export function sanitizeFieldName(name: string): string {
  const cleaned = name
    .replace(/\s+/g, ' ')
    .replace(/\./g, '_')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim();
  return Array.from(cleaned).slice(0, FORM_BUILDER_LIMITS.maxNameLength).join('').trim();
}

/**
 * Partial names of the form's root fields. New fields are added at the root, so a new name
 * collides with an existing fully qualified name exactly when a root node already has it.
 */
export function existingRootNames(doc: PdfDocument): Set<string> {
  const names = new Set<string>();
  const fields = doc.catalog.lookupMaybe('AcroForm', PdfDict)?.lookupMaybe('Fields', PdfArray);
  if (!fields) return names;
  const limit = Math.min(fields.size(), FORM_BUILDER_LIMITS.maxExistingFields);
  for (let i = 0; i < limit; i++) {
    const node = doc.context.lookupMaybe(fields.get(i), PdfDict);
    const partial = node?.lookupMaybe('T', PdfString, PdfHexString)?.decodeText();
    if (partial !== undefined) names.add(partial);
  }
  return names;
}

/** Hands out names, refusing or suffixing the ones already taken. */
export class FieldNameRegistry {
  readonly #taken: Set<string>;

  constructor(
    taken: Iterable<string>,
    private readonly policy: DuplicateNamePolicy = DuplicateNamePolicy.Fail
  ) {
    this.#taken = new Set(taken);
  }

  /** The sanitised name, reserved; with the suffix policy, the first free `name_N`. */
  claim(requested: string, fieldId: string): string {
    const base = sanitizeFieldName(requested);
    if (!base)
      throw new FormBuilderError(
        FormBuilderErrorCode.InvalidName,
        'the field name is empty once sanitised',
        fieldId
      );
    let name = base;
    if (this.#taken.has(name)) {
      if (this.policy !== DuplicateNamePolicy.Suffix)
        throw new FormBuilderError(
          FormBuilderErrorCode.DuplicateName,
          `a field named "${name}" already exists`,
          fieldId
        );
      name = this.#suffixed(base, fieldId);
    }
    this.#taken.add(name);
    return name;
  }

  #suffixed(base: string, fieldId: string): string {
    for (let n = 2; n <= FORM_BUILDER_LIMITS.maxNameSuffix; n++) {
      const suffix = `_${n}`;
      const stem = Array.from(base).slice(0, FORM_BUILDER_LIMITS.maxNameLength - suffix.length);
      const candidate = stem.join('') + suffix;
      if (!this.#taken.has(candidate)) return candidate;
    }
    throw new FormBuilderError(
      FormBuilderErrorCode.DuplicateName,
      `no free name could be derived from "${base}"`,
      fieldId
    );
  }
}
