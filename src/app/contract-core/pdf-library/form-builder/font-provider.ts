/**
 * The fallback font of built fields: when no font is given and a value needs glyphs Helvetica
 * lacks (Arabic, for example), the bytes come from a provider the application supplies, usually
 * the bundled IBM Plex Sans Arabic it fetched. The core itself never fetches anything.
 */
import { StandardFontMetrics } from '../fonts/standard-fonts';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';
import { FormFieldKind } from '../enums/form-builder-form-field-kind.enum';
import { drawableText } from './fonts';
import type { FormFieldSpec, FormFontProvider } from '../types/form-builder.types';
let registered: FormFontProvider | null = null;

/** Installs (or with null, removes) the provider used when a build passes none of its own. */
export function setFormFontProvider(provider: FormFontProvider | null): void {
  registered = provider;
}

/** The texts a field draws: values and defaults, and the labels of choice fields. */
function drawnTexts(spec: FormFieldSpec): string[] {
  switch (spec.kind) {
    case FormFieldKind.Text:
    case FormFieldKind.Date:
      return [spec.value ?? '', spec.defaultValue ?? ''];
    case FormFieldKind.Dropdown:
      return [
        ...spec.options.map(option => option.label ?? option.value),
        spec.selected ?? '',
        spec.defaultSelected ?? '',
      ];
    case FormFieldKind.ListBox:
      return [
        ...spec.options.map(option => option.label ?? option.value),
        ...(spec.selected ?? []),
        ...(spec.defaultSelected ?? []),
      ];
    default:
      return [];
  }
}

/** Whether some field shows text Helvetica (WinAnsi) cannot draw. */
export function needsFallbackFont(fields: readonly FormFieldSpec[]): boolean {
  const helvetica = StandardFontMetrics.of(StandardFontName.Helvetica);
  return fields.some(spec =>
    drawnTexts(spec).some(text => !helvetica.canEncode(drawableText(text).replace(/\r|\n/g, '')))
  );
}

/**
 * The fallback font bytes for these fields, asked of `provider` (else the installed one) only
 * when some field needs them; undefined when not needed, not provided or not delivered.
 */
export async function fallbackFontBytes(
  fields: readonly FormFieldSpec[],
  provider: FormFontProvider | undefined
): Promise<Uint8Array | undefined> {
  const source = provider ?? registered;
  if (!source || !needsFallbackFont(fields)) return undefined;
  try {
    const bytes = await source();
    return bytes && bytes.length ? bytes : undefined;
  } catch {
    return undefined;
  }
}
