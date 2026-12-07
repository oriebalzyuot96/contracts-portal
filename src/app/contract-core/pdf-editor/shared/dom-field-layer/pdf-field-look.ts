import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import {
  DEFAULT_APPROVAL,
  getBgColorFromTagColor,
  RECIPIENT_OPACITY,
  TagBgColor,
} from '../../../../shared/utils/color-utils';
import { hexToRgba } from '../../../../shared/utils/getRgbaColor';
import { LanguageCodeEnum } from '../../../../shared/types/enums/language-code.enum';
import { PdfFieldView } from '../../models/pdf-field-view.model';
import type { PdfFieldGear } from '../../models/dom-field-layer-pdf-field-gear.model';
import type { PdfFieldTag } from '../../models/dom-field-layer-pdf-field-tag.model';
import type { PdfFieldLook } from '../../models/dom-field-layer-pdf-field-look.model';
const APPROVAL_TEXT = '#0D121C';
const GEAR_SIZE = 15;
const OVERLAY_HEIGHT = 17 * 0.7;
const OVERLAY_GAP = 2;
const OVERLAY_FIT_LEFT = 52;
/** Natural sizes of the “Sign here” / “Initiate here” tags in `src/assets`. */
const SIGN_TAG = { width: 70, height: 17 };
const INITIAL_TAG = { width: 75, height: 17 };

const isRecipientTagBackground = (value: string): boolean => {
  const u = value.trim().toUpperCase();
  return Object.values(TagBgColor).some(t => String(t).toUpperCase() === u);
};

/** Same fallback chain as `PdfFieldHighlightService.createSettingsButton`. */
export function gearFill(field: FieldInterfaceNew): string {
  const data = field as FieldInterfaceNew & {
    bgBranding?: unknown;
    copyColor?: unknown;
    color?: unknown;
  };
  if (typeof data.bgBranding === 'string' && data.bgBranding) return data.bgBranding;
  const copyColor = typeof data.copyColor === 'string' ? data.copyColor.trim() : '';
  const color = typeof data.color === 'string' ? data.color.trim() : '';
  const tagOrHex = copyColor || color;
  if (tagOrHex && isRecipientTagBackground(tagOrHex))
    return String(getBgColorFromTagColor(tagOrHex as TagBgColor));
  if (tagOrHex) return tagOrHex;
  return String(getBgColorFromTagColor(TagBgColor.COLOR_0));
}

const hasValue = (field: FieldInterfaceNew): boolean => {
  const value = field.value;
  return (
    String(field.defaultValue ?? '').trim() !== '' ||
    value === true ||
    (value != null && value !== false && String(value).trim() !== '')
  );
};

const RGB_PREFIX = /^rgba?\(\s*([^,\s]+)\s*,\s*([^,\s]+)\s*,\s*([^,\s)]+)/;

/** The colour at the given opacity, or '' when it is neither hex nor rgb(a). */
function tint(color: string | undefined, opacity: number): string {
  const value = color?.trim() ?? '';
  if (value.startsWith('#')) {
    try {
      return hexToRgba(value, opacity);
    } catch {
      return '';
    }
  }
  const rgb = RGB_PREFIX.exec(value);
  return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${opacity})` : '';
}

/**
 * Applies the approval look in a fixed order: `clearFieldHighlights` on every
 * field, then `applyFieldHighlight` on the focused one. Only top-level children change;
 * shapes inside nested groups (radio options, clipped round stamp) keep their own colours.
 */
export function applyApprovalLook(
  view: PdfFieldView,
  field: FieldInterfaceNew,
  look: PdfFieldLook
): PdfFieldView & { groupFill: string | null } {
  const filled = hasValue(field);
  const requiredEmpty = !!field.required && !filled;
  const requiredStroke = 'var(--required-marker)';
  const bgBranding = (field as FieldInterfaceNew & { bgBranding?: string }).bgBranding;
  const focusedFill = look.focused
    ? tint(bgBranding, RECIPIENT_OPACITY) ||
      tint(look.highlightColor ?? DEFAULT_APPROVAL.color, RECIPIENT_OPACITY) ||
      'transparent'
    : null;

  const boxes = view.boxes.map(box => {
    if (box.nested) return box;
    if (box.round) return { ...box, stroke: null, fill: 'transparent' };
    if (look.focused) {
      return {
        ...box,
        stroke: requiredEmpty ? requiredStroke : (look.highlightColor ?? DEFAULT_APPROVAL.color),
        dashed: requiredEmpty,
        dashArray: requiredEmpty ? '6 4' : undefined,
        fill: focusedFill!,
      };
    }
    if (look.outlinePulse) {
      return {
        ...box,
        stroke: requiredEmpty
          ? requiredStroke
          : (look.highlightColor ?? DEFAULT_APPROVAL.color),
        dashed: requiredEmpty,
        dashArray: requiredEmpty ? '5 4' : undefined,
        fill: 'transparent',
      };
    }
    if (requiredEmpty || look.markRequired) {
      return {
        ...box,
        stroke: requiredStroke,
        dashed: true,
        dashArray: '5 4',
        fill: String(DEFAULT_APPROVAL.bgColor),
      };
    }
    return {
      ...box,
      stroke: String(DEFAULT_APPROVAL.color),
      dashed: !filled,
      dashArray: undefined,
      fill: String(DEFAULT_APPROVAL.bgColor),
    };
  });
  const texts = view.texts.map(text => (text.nested ? text : { ...text, color: APPROVAL_TEXT }));

  return {
    ...view,
    boxes,
    texts,
    ticks: [],
    triangles: [],
    groupFill: String(DEFAULT_APPROVAL.bgColor),
  };
}

export function gearFor(view: PdfFieldView, field: FieldInterfaceNew): PdfFieldGear {
  const b = view.bounds;
  return {
    x: b.x + b.width - GEAR_SIZE / 2,
    y: b.y - GEAR_SIZE / 2,
    size: GEAR_SIZE,
    fill: gearFill(field),
  };
}

/** “Sign here” / “Initiate here” tag, placed like `PdfSignatureOverlayService`. */
export function signHereTag(
  view: PdfFieldView,
  field: FieldInterfaceNew,
  lang: string
): PdfFieldTag | null {
  const data = field as FieldInterfaceNew & {
    defaultLabel?: unknown;
    isOverlayImageVisible?: boolean;
  };
  if (String(field.defaultValue ?? '').trim() || data.isOverlayImageVisible === true) return null;
  const label = typeof data.defaultLabel === 'string' ? data.defaultLabel.toLowerCase() : '';
  const isSignature =
    field.type === FieldType.Signature ||
    (field.type === FieldType.Image && label.includes('signature'));
  const isInitial =
    field.type === FieldType.Initials ||
    (field.type === FieldType.Image && (label === 'initials' || label.includes('initial')));
  if (!isSignature && !isInitial) return null;

  const lng = lang === LanguageCodeEnum.Arabic ? 'AR' : 'EN';
  const kind = isSignature ? 'Sign here' : 'Initiate here';
  const natural = isSignature ? SIGN_TAG : INITIAL_TAG;
  const width = (natural.width * OVERLAY_HEIGHT) / natural.height;
  const b = view.bounds;
  const movedRight = b.x - OVERLAY_FIT_LEFT < 0;
  let x = movedRight ? b.x + b.width + OVERLAY_GAP : b.x - width - OVERLAY_GAP;
  if (!movedRight && x < 0) x = b.x + b.width + OVERLAY_GAP;
  return {
    x,
    y: b.y + b.height / 2 - OVERLAY_HEIGHT / 2,
    width,
    height: OVERLAY_HEIGHT,
    src: `assets/${kind} ${movedRight ? 'left' : 'right'} ${lng}.svg`,
  };
}
