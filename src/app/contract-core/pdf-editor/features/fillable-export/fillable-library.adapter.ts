import { InjectionToken } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library/document';
import { PdfEncryptedError } from '@contract-core/pdf-library/errors';
import { buildFormFields, DuplicateNamePolicy, FormBuilderError, FormFieldKind, fromEditorField, needsFallbackFont, ReadingDirection } from '@contract-core/pdf-library/form-builder';
import type { FormFieldSpec } from '@contract-core/pdf-library/form-builder';
import { FillableFailure } from '../../enums/fillable-export-fillable-failure.enum';
import { FillableKind } from '../../enums/fillable-export-fillable-kind.enum';
import { FillableExportError } from './fillable-export.error';
import type { EditorFormField, FillableBuildOptions, FillableBuildResult, FillableLibrary } from '../../types/fillable-export.types';

const KINDS: Readonly<Partial<Record<FormFieldKind, FillableKind>>> = {
  [FormFieldKind.Text]: FillableKind.Text,
  [FormFieldKind.Date]: FillableKind.Date,
  [FormFieldKind.Checkbox]: FillableKind.Checkbox,
  [FormFieldKind.RadioGroup]: FillableKind.RadioGroup,
  [FormFieldKind.Dropdown]: FillableKind.Dropdown,
  [FormFieldKind.Signature]: FillableKind.Signature,
  [FormFieldKind.Initials]: FillableKind.Initials,
};

async function open(bytes: Uint8Array): Promise<PdfDocument> {
  let doc: PdfDocument;
  try {
    doc = await PdfDocument.load(bytes);
  } catch (error) {
    throw new FillableExportError(
      error instanceof PdfEncryptedError ? FillableFailure.Protected : FillableFailure.Failed
    );
  }
  if (doc.isEncrypted) throw new FillableExportError(FillableFailure.Protected);
  if (doc.isSigned()) throw new FillableExportError(FillableFailure.Signed);
  return doc;
}

/**
 * Form field names people can read in a PDF reader's form list instead of the editor's ids: the
 * field's label, or its kind when it has none, numbered when several share it ("Signature 1",
 * "Signature 2"). Names the file already uses are avoided by the builder.
 */
export function withReadableNames(
  items: readonly { readonly spec: FormFieldSpec; readonly label: string }[]
): FormFieldSpec[] {
  const bases = items.map(({ spec, label }) => {
    const text = label.replace(/\s+/g, ' ').trim() || spec.kind;
    return text.charAt(0).toUpperCase() + text.slice(1);
  });
  const totals = new Map<string, number>();
  for (const base of bases) totals.set(base, (totals.get(base) ?? 0) + 1);
  const seen = new Map<string, number>();
  return items.map(({ spec }, index) => {
    const base = bases[index];
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...spec, name: (totals.get(base) ?? 0) > 1 ? `${base} ${n}` : base };
  });
}

async function build(
  bytes: Uint8Array,
  fields: readonly EditorFormField[],
  options: FillableBuildOptions
): Promise<FillableBuildResult> {
  const doc = await open(bytes);
  const specs = withReadableNames(
    fields.flatMap(field => {
      const spec = fromEditorField(field);
      return spec ? [{ spec, label: field.description?.trim() ?? '' }] : [];
    })
  );
  const needsFont = needsFallbackFont(specs);
  let fontLoaded = false;
  const fontProvider = async (): Promise<Uint8Array | undefined> => {
    const bytes = await options.loadFont();
    fontLoaded = bytes.length > 0;
    return bytes;
  };
  try {
    const result = await buildFormFields(doc, specs, {
      fontProvider: needsFont ? fontProvider : undefined,
      duplicateNames: DuplicateNamePolicy.Suffix,
      direction: options.rtl ? ReadingDirection.Rtl : ReadingDirection.Ltr,
    });
    return {
      bytes: await doc.save(),
      written: result.fields.length,
      drawnByReader: result.fields.filter(field => field.needsViewerAppearance).length,
      fontMissing: needsFont && !fontLoaded,
      warnings: result.warnings,
    };
  } catch (error) {
    if (error instanceof FormBuilderError) {
      throw new FillableExportError(FillableFailure.InvalidField, error.fieldId);
    }
    throw new FillableExportError(FillableFailure.Failed);
  }
}

/** The AcroForm builder of `core/pdf/form-builder`, fed from the editor's field model. */
export const LIBRARY_FILLABLE: FillableLibrary = {
  kindOf: field => {
    const kind = fromEditorField(field)?.kind;
    return (kind && KINDS[kind]) ?? null;
  },
  build,
};

export const PDF_FILLABLE_LIBRARY = new InjectionToken<FillableLibrary | null>(
  'PDF_FILLABLE_LIBRARY',
  { providedIn: 'root', factory: () => LIBRARY_FILLABLE }
);