/**
 * Builds fillable AcroForm fields (ISO 32000-1 12.7) in a document from field specs: field and
 * widget dictionaries, appearance streams, fonts in /DR, tab order and /NeedAppearances.
 */
import type { PdfDocument } from '../document';
import { grayscale } from '../graphics';
import { PdfString } from '../objects';
import type { PdfFont } from '../types/page.types';
import { openAcroForm, settleNeedAppearances } from './acroform';
import { DuplicateNamePolicy } from '../enums/form-builder-duplicate-name-policy.enum';
import { FormFieldKind } from '../enums/form-builder-form-field-kind.enum';
import { ReadingDirection } from '../enums/form-builder-reading-direction.enum';
import { createField } from './fields';
import type { FieldBuildContext, PlacedWidget } from '../types/form-builder-fields.types';
import { fallbackFontBytes } from './font-provider';
import { defaultAppearance, FormFonts } from './fonts';
import type {
  BuiltFormField,
  FormBuilderOptions,
  FormBuildResult,
  FormFieldSpec,
} from '../types/form-builder.types';
import { pageFrame } from './geometry';
import type { PageFrame } from '../types/form-builder-geometry.types';
import { existingRootNames, FieldNameRegistry } from './names';
import { applyTabOrder } from './tab-order';
import { validateSpecs } from './validate';

const DEFAULT_BORDER = grayscale(0.6);
const BLACK = grayscale(0);

/** The caller's font, else the provider's fallback font when some value needs one. */
async function complexFont(
  doc: PdfDocument,
  fields: readonly FormFieldSpec[],
  options: FormBuilderOptions,
  warnings: string[]
): Promise<PdfFont | undefined> {
  if (options.font) return FormFonts.resolveComplex(doc, options.font);
  const bytes = await fallbackFontBytes(fields, options.fontProvider);
  if (!bytes) return undefined;
  try {
    return await FormFonts.resolveComplex(doc, bytes);
  } catch {
    warnings.push('The fallback font from the font provider could not be read; it is not used');
    return undefined;
  }
}

/**
 * Adds one form field per spec to the document. Specs are validated and named first, so a
 * {@link FormBuilderError} leaves the document untouched. Rectangles are given on the page as
 * displayed (see {@link ViewRect}); an existing form keeps its fields, resources and settings.
 */
export async function buildFormFields(
  doc: PdfDocument,
  fields: readonly FormFieldSpec[],
  options: FormBuilderOptions = {}
): Promise<FormBuildResult> {
  const pages = doc.getPages();
  const frames = new Map<number, PageFrame>();
  const frameOf = (pageIndex: number): PageFrame | undefined => {
    const page = pages[pageIndex];
    if (!page) return undefined;
    let frame = frames.get(pageIndex);
    if (!frame) frames.set(pageIndex, (frame = pageFrame(page)));
    return frame;
  };
  validateSpecs(fields, frameOf);
  const registry = new FieldNameRegistry(
    existingRootNames(doc),
    options.duplicateNames ?? DuplicateNamePolicy.Fail
  );
  const names = fields.map(spec => registry.claim(spec.name ?? spec.id, spec.id));
  const warnings: string[] = [];
  const complex = await complexFont(doc, fields, options, warnings);

  const handle = openAcroForm(doc);
  const fonts = new FormFonts(doc, handle.fonts, complex);
  const borderWidth = Math.max(0, options.borderWidth ?? 1);
  const borderColor =
    options.borderColor === null ? undefined : (options.borderColor ?? DEFAULT_BORDER);
  const context: FieldBuildContext = {
    doc,
    fonts,
    style: {
      borderWidth: Number.isFinite(borderWidth) ? borderWidth : 1,
      borderColor,
      backgroundColor: options.backgroundColor,
    },
    textColor: options.textColor ?? BLACK,
    frameOf: pageIndex => frameOf(pageIndex)!,
  };
  if (!handle.form.has('DA'))
    handle.form.set('DA', PdfString.of(defaultAppearance(fonts.standard(), 0, BLACK)));

  const built: BuiltFormField[] = [];
  const byPage = new Map<number, PlacedWidget[]>();
  let undrawn = false;
  fields.forEach((spec, index) => {
    const created = createField(context, spec, names[index], index);
    handle.fields.push(created.ref);
    for (const widget of created.widgets) {
      const list = byPage.get(widget.pageIndex) ?? [];
      list.push(widget);
      byPage.set(widget.pageIndex, list);
    }
    if (!created.drawn) {
      undrawn = true;
      warnings.push(
        `Field "${names[index]}": no available font has glyphs for its text; the viewer draws it`
      );
    }
    built.push({
      id: spec.id,
      name: names[index],
      kind: spec.kind,
      ref: created.ref,
      widgets: created.widgets.map(widget => widget.ref),
      needsViewerAppearance: !created.drawn,
    });
  });

  const direction = options.direction ?? ReadingDirection.Ltr;
  for (const [pageIndex, widgets] of byPage) applyTabOrder(pages[pageIndex], widgets, direction);
  fonts.finalize();

  const needAppearances = settleNeedAppearances(handle, undrawn);
  if (needAppearances && !undrawn)
    warnings.push('The form already asked viewers to draw its fields; /NeedAppearances is kept');
  const signatures = built.some(
    field => field.kind === FormFieldKind.Signature || field.kind === FormFieldKind.Initials
  );
  if (needAppearances && signatures)
    warnings.push(
      '/NeedAppearances is set alongside signature fields; some viewers then report signatures as changed'
    );
  return {
    fields: built,
    byId: new Map(built.map(field => [field.id, field])),
    needAppearances,
    warnings,
  };
}
