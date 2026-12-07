import { CharNumber } from '../../../core/enums/char-dialog.enum';
import {
  CharCase,
  CharFormat,
  CharPosition,
  CharRelief,
  CharStrike,
  KERN_LIMIT,
  SCALE_RANGE,
  SPACING_LIMIT,
  withTransparency,
} from '../../../engine/char-format';
import { effectsCss } from '../../../engine/text-effects';

/** Largest size the sample shows text at, so a 72 pt choice still fits the dialog. */
const PREVIEW_MAX_PT = 32;

const LIMITS: Record<CharNumber, [number, number]> = {
  [CharNumber.Size]: [1, 1638],
  [CharNumber.SizeCs]: [1, 1638],
  [CharNumber.Offset]: [1, 100],
  [CharNumber.Scale]: [SCALE_RANGE[0], SCALE_RANGE[1]],
  [CharNumber.Spacing]: [-SPACING_LIMIT, SPACING_LIMIT],
  [CharNumber.Kern]: [1, KERN_LIMIT],
};

/** A typed number for a field, kept in Word's range; sizes go in half points, null when not a number. */
export function readCharNumber(field: CharNumber, text: string): number | null {
  const n = parseFloat(text.replace(',', '.').replace('٫', '.'));
  if (!Number.isFinite(n)) return null;
  const [lo, hi] = LIMITS[field];
  const v = Math.max(lo, Math.min(hi, n));
  if (field === CharNumber.Size || field === CharNumber.SizeCs) return Math.round(v * 2) / 2;
  if (field === CharNumber.Spacing) return Math.round(v * 20) / 20;
  return Math.round(v);
}

/** CSS of the dialog's sample for the Latin (`complex` false) or the Arabic text. */
export function charPreviewStyle(f: CharFormat, complex: boolean): Record<string, string> {
  const size = Math.min(PREVIEW_MAX_PT, complex ? f.sizeCs : f.size);
  const font = complex ? f.fontCs : f.font;
  const css: Record<string, string> = {
    'font-family': `"${font.replace(/["\\]/g, '')}", sans-serif`,
    'font-size': `${size}pt`,
    'font-weight': (complex ? f.boldCs : f.bold) ? 'bold' : 'normal',
    'font-style': (complex ? f.italicCs : f.italic) ? 'italic' : 'normal',
    color: f.transparency
      ? withTransparency(f.color ? '#' + f.color : null, f.transparency)
      : f.color
        ? '#' + f.color
        : 'inherit',
  };
  if (f.strike !== CharStrike.None) {
    css['text-decoration-line'] = 'line-through';
    if (f.strike === CharStrike.Double) css['text-decoration-style'] = 'double';
  }
  if (f.caps === CharCase.Caps) css['text-transform'] = 'uppercase';
  if (f.caps === CharCase.SmallCaps) css['font-variant'] = 'small-caps';
  const fx = effectsCss({
    outline: f.outline ? { color: 'currentColor', width: 0.75, hollow: true } : null,
    shadow: f.shadow ? { x: 1, y: 1, blur: 0, color: 'rgba(0,0,0,0.5)' } : null,
    glow: null,
    ...(f.relief === CharRelief.Emboss ? { relief: 'emboss' as const } : {}),
    ...(f.relief === CharRelief.Engrave ? { relief: 'imprint' as const } : {}),
  });
  for (const rule of fx.split(';').filter(Boolean)) {
    const at = rule.indexOf(':');
    css[rule.slice(0, at)] = rule.slice(at + 1);
  }
  if (f.position === CharPosition.Superscript || f.position === CharPosition.Subscript) {
    css['font-size'] = `${size * 0.65}pt`;
    css['vertical-align'] = f.position === CharPosition.Superscript ? 'super' : 'sub';
  }
  if (f.position === CharPosition.Raised || f.position === CharPosition.Lowered) {
    const shift = (size * f.offset) / 100;
    css['position'] = 'relative';
    css['top'] = `${f.position === CharPosition.Raised ? -shift : shift}pt`;
  }
  if (f.spacing) css['letter-spacing'] = `${f.spacing}pt`;
  if (f.scale !== 100) {
    css['display'] = 'inline-block';
    css['transform'] = `scaleX(${f.scale / 100})`;
  }
  if (f.border) css['outline'] = `0.5pt solid #${f.border}`;
  if (f.shading) css['background'] = '#' + f.shading;
  if (f.hidden) {
    css['opacity'] = '0.55';
    css['text-decoration-line'] = [css['text-decoration-line'], 'underline']
      .filter(Boolean)
      .join(' ');
    css['text-decoration-style'] = 'dotted';
  }
  return css;
}
