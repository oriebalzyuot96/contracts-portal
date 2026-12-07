import { FieldBorderStyle } from '../../enums/field-border-style.enum';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { PdfFieldView } from '../../models/pdf-field-view.model';
import type { FieldAppearance } from '../../models/dom-field-layer-field-appearance.model';
import { APPEARANCE_KEYS, APPEARANCE_BORDER_STYLES } from '../../constants/dom-field-layer.constants';

const MAX_RADIUS = 48;
const HEX = /^#[0-9a-f]{6}$/i;
const STYLES = new Set<string>(APPEARANCE_BORDER_STYLES);

const DASH: Record<FieldBorderStyle, string | null> = {
  [FieldBorderStyle.None]: null,
  [FieldBorderStyle.Solid]: 'none',
  [FieldBorderStyle.Dashed]: '6 4',
  [FieldBorderStyle.Dotted]: '1 3',
};

const unit = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1, Math.max(0, Math.round(value * 100) / 100))
    : undefined;

const radiusOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MAX_RADIUS, Math.max(0, Math.round(value)))
    : undefined;

const styleOf = (value: unknown): FieldBorderStyle | undefined =>
  typeof value === 'string' && STYLES.has(value) ? (value as FieldBorderStyle) : undefined;

const colorOf = (value: unknown): string | undefined =>
  typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : undefined;

/** The field's own look, ignoring anything malformed (from an old draft or a hand-edited file). */
export function appearanceOf(field: FieldInterfaceNew): FieldAppearance {
  const look: FieldAppearance = {
    radius: radiusOf(field[APPEARANCE_KEYS.radius]),
    borderStyle: styleOf(field[APPEARANCE_KEYS.borderStyle]),
    borderColor: colorOf(field[APPEARANCE_KEYS.borderColor]),
    fillOpacity: unit(field[APPEARANCE_KEYS.fillOpacity]),
    opacity: unit(field[APPEARANCE_KEYS.opacity]),
  };
  for (const key of Object.keys(look) as (keyof FieldAppearance)[]) {
    if (look[key] === undefined) delete look[key];
  }
  return look;
}

export function hasAppearance(field: FieldInterfaceNew): boolean {
  return Object.keys(appearanceOf(field)).length > 0;
}

/**
 * The field change for an appearance edit: values are clamped, and `null` puts a part back to the
 * default. Unknown values are dropped rather than saved.
 */
export function appearanceChange(change: {
  [K in keyof FieldAppearance]?: FieldAppearance[K] | null;
}): Partial<FieldInterfaceNew> {
  const out: Record<string, string | number | undefined> = {};
  const put = (key: keyof FieldAppearance, value: string | number | undefined) => {
    out[APPEARANCE_KEYS[key]] = value;
  };
  if ('radius' in change)
    put('radius', change.radius === null ? undefined : radiusOf(change.radius));
  if ('borderStyle' in change)
    put('borderStyle', change.borderStyle === null ? undefined : styleOf(change.borderStyle));
  if ('borderColor' in change)
    put('borderColor', change.borderColor === null ? undefined : colorOf(change.borderColor));
  if ('fillOpacity' in change)
    put('fillOpacity', change.fillOpacity === null ? undefined : unit(change.fillOpacity));
  if ('opacity' in change)
    put('opacity', change.opacity === null ? undefined : unit(change.opacity));
  return out as Partial<FieldInterfaceNew>;
}

/** Every part back to the default, as one change. */
export function appearanceReset(): Partial<FieldInterfaceNew> {
  return appearanceChange({
    radius: null,
    borderStyle: null,
    borderColor: null,
    fillOpacity: null,
    opacity: null,
  });
}

/**
 * Draws the look on the field's outer box (the first top-level box that is not round): radius,
 * edge colour and style, and fill opacity. Inner shapes (radio circles, check boxes) keep theirs.
 */
export function applyAppearance(view: PdfFieldView, look: FieldAppearance): PdfFieldView {
  if (!Object.keys(look).length) return view;
  const outer = view.boxes.findIndex(box => !box.round && !box.nested);
  if (outer < 0) return view;
  const boxes = view.boxes.map((box, i) => {
    if (i !== outer) return box;
    const style = look.borderStyle;
    return {
      ...box,
      radius: look.radius ?? box.radius,
      stroke:
        style === FieldBorderStyle.None ? null : (look.borderColor ?? box.stroke ?? '#000000'),
      dashed: style
        ? style !== FieldBorderStyle.Solid && style !== FieldBorderStyle.None
        : box.dashed,
      dashArray: style ? DASH[style] : box.dashArray,
      fillOpacity: look.fillOpacity ?? box.fillOpacity,
    };
  });
  return { ...view, boxes };
}

/**
 * CSS custom properties for the field's host. The editor's field look draws the outer box from
 * these (its stylesheet out-ranks the SVG attributes), so a field's own values win over the
 * editor-wide corner roundness.
 */
export function appearanceVars(look: FieldAppearance): Record<string, string | null> {
  const style = look.borderStyle;
  return {
    '--pdf-field-radius': look.radius === undefined ? null : `${look.radius}px`,
    '--pdf-field-dash': style ? (DASH[style] ?? 'none') : null,
    '--pdf-field-stroke-width': style === FieldBorderStyle.None ? '0' : null,
  };
}
