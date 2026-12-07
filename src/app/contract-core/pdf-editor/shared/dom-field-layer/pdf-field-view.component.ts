import { fieldKey } from '../helper/field-key';
import { type ResizeDir } from '../../pdf-layout';
import { RESIZE_DIRS } from '../../constants/layout.constants';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FIELD_TYPE_LABEL } from '../../constants/fields-list.constants';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { fieldAccessibleName } from './pdf-field-name';
import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import {
  buildPdfFieldView,
  FIELD_DASH,
  IMAGE_VALUE_FIELD_TYPES,
  PdfFieldView,
  ViewBox,
} from '../../models/pdf-field-view.model';
import { applyApprovalLook, gearFor, signHereTag } from './pdf-field-look';
import type { SignHereSide } from './sign-here-side';
import { PdfFieldGear } from '../../models/dom-field-layer-pdf-field-gear.model';
import { PdfFieldLayerMode } from '../../enums/dom-field-layer-pdf-field-layer-mode.enum';
import { PdfFieldLook } from '../../models/dom-field-layer-pdf-field-look.model';
import { PdfFieldTag } from '../../models/dom-field-layer-pdf-field-tag.model';
import { PdfSignerFieldState } from '../../enums/dom-field-layer-pdf-signer-field-state.enum';
import { signerFieldState } from './pdf-signer-field-state';
import type { PdfFieldControl } from '../../types/pdf-field-view.types';
import { appearanceOf, appearanceVars, applyAppearance } from './pdf-field-appearance';
import { chromeOnRight } from './pdf-field-chrome-side';
import { InlineSvgComponent } from '../../../../shared/components/ui/inline-svg/inline-svg.component';
import { isRotatable, rotationOf } from '../../pdf-field-rotation';
import { turnedBounds, turnedResize, turnHandleSide } from '../../pdf-field-turn';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import {
  DEFAULT_LOOK,
  INLINE_DATE_FIELD_TYPES,
  INLINE_FIELD_DONE_ICON,
  INLINE_FIELD_ICON,
  INLINE_IMAGE_FIELD_TYPES,
  INLINE_TEXT_FIELD_TYPES,
} from '../../constants/dom-field-layer-2.constants';
import type {
  ApprovalInlineTextEntry,
  InlineTextEntryError,
} from '../../types/approval-inline-text-entry.types';
import { PDF_EDITOR_BRANDING } from '../helper/pdf-editor-branding.token';
export type { PdfFieldControl } from '../../types/pdf-field-view.types';

const SIGNER_STATE_KEY: Record<PdfSignerFieldState, string> = {
  [PdfSignerFieldState.Required]: 'PDF_EDITOR_FIELD_STATE_REQUIRED',
  [PdfSignerFieldState.Optional]: 'PDF_EDITOR_FIELD_STATE_OPTIONAL',
  [PdfSignerFieldState.Done]: 'PDF_EDITOR_FIELD_STATE_DONE',
  [PdfSignerFieldState.Others]: 'PDF_EDITOR_FIELD_STATE_READ_ONLY',
};

const BOX_PROMPT_KEY: Partial<Record<string, string>> = {
  [FieldType.Signature]: 'WORD_EDITOR_SIGN_HERE',
  [FieldType.Initials]: 'APPROVAL_FIELD_INITIAL_HERE',
};

const naturalSizes = new Map<string, Promise<{ width: number; height: number }>>();
const MAX_CACHED_SIZES = 50;

function naturalSizeOf(src: string, isSvg: boolean): Promise<{ width: number; height: number }> {
  const key = isSvg ? `svg:${src}` : src;
  const cached = naturalSizes.get(key);
  if (cached) return cached;
  const pending = new Promise<{ width: number; height: number }>(resolve => {
    const image = new Image();
    const url = isSvg
      ? URL.createObjectURL(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }))
      : src;
    const done = (): void => {
      if (isSvg) URL.revokeObjectURL(url);
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onload = done;
    image.onerror = done;
    image.src = url;
  });
  naturalSizes.set(key, pending);
  if (naturalSizes.size > MAX_CACHED_SIZES) {
    const oldest = naturalSizes.keys().next().value;
    if (oldest !== undefined) naturalSizes.delete(oldest);
  }
  return pending;
}
/**
 * Draws one field in PDF points, scaled by `zoom`.
 * Edit controls keep a fixed screen size; the approval gear and
 * “Sign here” tag are scene objects and scale with zoom.
 */
/** A field's colour as the server sent it, made opaque; null when it has none the browser can draw. */
export function fieldOwnColour(field: FieldInterfaceNew): string | null {
  const data = field as FieldInterfaceNew & { copyColor?: unknown; color?: unknown };
  const raw = [data.copyColor, data.color].find(
    (value): value is string => typeof value === 'string' && !!value.trim()
  );
  if (!raw) return null;
  const colour = raw.trim().replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgb($1,$2,$3)');
  const plain =
    /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(colour) || /^rgb\(/i.test(colour);
  const known = typeof CSS !== 'undefined' && !!CSS.supports?.('color', colour);
  return plain || known ? colour : null;
}

interface EnlargeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where along its own side a field grows from, 0 to 1: its place between the two page edges. */
function growsFrom(start: number, size: number, page: number): number {
  return page > size ? Math.min(1, Math.max(0, start / (page - size))) : 0.5;
}

const ENLARGE_GAP = 2;
/** Above this many fields on one page the pairs are not compared; the page limit alone applies. */
const ENLARGE_PAIRS_LIMIT = 150;

/** How far two fields can grow, on one axis, before the gap between them closes; 0 when there is none. */
function growthUntilTouch(
  aStart: number,
  aSize: number,
  aFrom: number,
  bStart: number,
  bSize: number,
  bFrom: number
): number {
  if (aStart > bStart) return growthUntilTouch(bStart, bSize, bFrom, aStart, aSize, aFrom);
  const gap = bStart - (aStart + aSize) - ENLARGE_GAP;
  if (gap < 0) return 0;
  const closing = (1 - aFrom) * aSize + bFrom * bSize;
  return closing > 0 ? 1 + gap / closing : Infinity;
}

/**
 * How large each field of a page may be drawn by the signing page "larger fields" option before
 * it reaches a field beside it, all fields growing together. Fields that already touch stay as
 * they are. One number per box, in the order given; never below 1. O(n²) for the fields of a page.
 */
export function enlargeLimits(
  boxes: readonly EnlargeBox[],
  pageWidth: number,
  pageHeight: number
): number[] {
  if (boxes.length > ENLARGE_PAIRS_LIMIT) return boxes.map(() => Infinity);
  const from = boxes.map(box => ({
    x: growsFrom(box.x, box.width, pageWidth),
    y: growsFrom(box.y, box.height, pageHeight),
  }));
  return boxes.map((a, i) => {
    let limit = Infinity;
    boxes.forEach((b, j) => {
      if (i === j) return;
      const across = growthUntilTouch(a.x, a.width, from[i].x, b.x, b.width, from[j].x);
      const down = growthUntilTouch(a.y, a.height, from[i].y, b.y, b.height, from[j].y);
      limit = Math.min(limit, Math.max(across, down, 1));
    });
    return limit;
  });
}

export function enlargeWithinPage(
  box: EnlargeBox,
  pageWidth: number,
  pageHeight: number
): { origin: string; max: number } | null {
  if (pageWidth <= 0 || pageHeight <= 0 || box.width <= 0 || box.height <= 0) return null;
  const along = (start: number, size: number, page: number): number =>
    growsFrom(start, size, page) * 100;
  const origin = `${along(box.x, box.width, pageWidth).toFixed(2)}% ${along(box.y, box.height, pageHeight).toFixed(2)}%`;
  const max = Math.max(1, Math.min(pageWidth / box.width, pageHeight / box.height));
  return { origin, max: Number(max.toFixed(3)) };
}

/** Two round buttons and the recipient chip at its widest, with their gaps. */
const CHROME_ROW_ROOM_PX = 260;

@Component({
  selector: 'dc-pdf-field-view',
  imports: [TranslateModule, InlineSvgComponent],
  templateUrl: './pdf-field-view.component.html',
  styleUrl: './pdf-field-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.left.px]': 'box().x * zoom()',
    '[style.top.px]': 'box().y * zoom()',
    '[style.width.px]': 'box().width * zoom()',
    '[style.height.px]': 'box().height * zoom()',
    '[style.--pdf-field-chrome-lift.px]': 'chromeShift().lift',
    '[style.--pdf-field-chrome-inset.px]': 'chromeShift().inset',
    '[style.--pdf-field-accent]': 'accent()',
    '[style.--pdf-field-tone]': 'tone()',
    '[style.transform]': 'previewTransform()',
    '[style.transform-origin]': 'enlargeFrom()?.origin ?? null',
    '[style.--sign-field-scale-max]': 'enlargeFrom()?.max ?? null',
    '[class.interactive]': 'look().interactive',
    '[class.locked]': '!look().interactive && !!look().locked',
    '[class.controls-rtl]': 'controlsRight()',
    '[class.approval]': "look().mode === 'approval'",
    '[class.field-focused]': "look().mode === 'approval' && look().focused",
    '[class.chip-below]': 'chipBelow()',
    '[class.chrome-at-end]': 'chromeAtEnd()',
    '[class.field-pulse]': "look().mode === 'approval' && !!look().outlinePulse",
    '[class.field-empty-mark]': "look().mode === 'approval' && !!look().emptyMark",
    '[class.field-review]': "look().mode === 'edit' && !!look().outlinePulse",
    '[class.field-review-empty]': "look().mode === 'edit' && !!look().emptyMark",
    '[class.field-mine]': 'ownInline()',
    '[class.field-movable]':
      "look().mode === 'approval' && look().interactive && !!look().controls.move",
    '[class.field-resizable]': 'signerHandles()',
    '[class.field-picked]': 'arrangeBar()',
    '[class.field-arranging]': "look().mode === 'approval' && !!preview()",
    '[attr.tabindex]': 'tabIndexValue()',
    '[class.field-required-empty]': "signerState() === 'required'",
    '[class.field-done]': "signerState() === 'done'",
    '[class.field-others]': "signerState() === 'others'",
    '[attr.data-signer-state]': 'signerState()',
    '[style.--pdf-field-focus-color]': 'look().focused ? (look().highlightColor ?? null) : null',
    '[style.--pdf-field-radius]': "vars()['--pdf-field-radius']",
    '[style.--pdf-field-dash]': "vars()['--pdf-field-dash']",
    '[style.--pdf-field-stroke-width]': "vars()['--pdf-field-stroke-width']",
    role: 'group',
    '[attr.aria-label]': 'accessibleName()',
    '[attr.aria-describedby]': 'arrangeHintKey() ? arrangeHintId() : null',
    '[attr.data-field-id]': 'key()',
    '[attr.title]': "look().mode === 'edit' ? (look().owner?.name ?? null) : null",
    '(pointerdown)': 'onFieldDown($event)',
    '(pointerenter)': 'onHover($event, true)',
    '(pointerleave)': 'onHover($event, false)',
    '(keydown)': 'onKeyDown($event)',
  },
})
export class PdfFieldViewComponent {
  protected readonly key = computed(() => fieldKey(this.field()));
  readonly field = input.required<FieldInterfaceNew>();
  readonly zoom = input<number>(1);
  readonly lang = input<string>('en');
  readonly look = input<PdfFieldLook>(DEFAULT_LOOK);
  /** Live drag / resize feedback in CSS px, until the new geometry is committed. */
  readonly preview = input<{
    dx: number;
    dy: number;
    scale: number;
    rotation?: number;
  } | null>(null);

  /** Approval hosts only: when set, the signer's text fields are typed on the page. */
  readonly inlineTextEntry = input<ApprovalInlineTextEntry | null>(null);
  /** The page this field sits on, in page units; 0 when the host does not say. */
  readonly pageWidth = input(0);
  readonly pageHeight = input(0);
  /** How large the field may be drawn before it reaches a field beside it; null when not limited. */
  readonly enlargeLimit = input<number | null>(null);
  /** Approval: where the "Sign here" tag sits, chosen by the page layer from the fields around. */
  readonly signHereSide = input<SignHereSide>('left');

  readonly fieldDown = output<PointerEvent>();
  readonly controlDown = output<{ control: PdfFieldControl; event: PointerEvent }>();
  readonly resetRotation = output<void>();
  /** Approval: a key pressed on the field the signer picked to move or resize. */
  readonly arrangeKey = output<KeyboardEvent>();
  /** Editing: a key pressed on the focused field; the layer moves focus, selects or deletes. */
  readonly editKey = output<KeyboardEvent>();
  /** Editing: this field is where Tab lands; the other fields of the page are reached with arrows. */
  readonly tabStop = input(false);
  readonly arrangeAction = output<'edit' | 'reset'>();

  private readonly translate = inject(TranslateService);
  private readonly branding = inject(PDF_EDITOR_BRANDING);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /**
   * The colour a signer's field is marked with on hover and when highlighted: the field's own
   * colour from the server when it has one, otherwise the sender's branding colour. Null leaves
   * the theme's default.
   */
  protected readonly tone = computed(() => {
    if (this.look().mode !== 'approval') return null;
    return (
      (this.branding.appliedBrandColor() || this.branding.brandColor() || null) ??
      this.appearance().borderColor ??
      fieldOwnColour(this.field()) ??
      null
    );
  });
  private readonly appLang = toSignal(this.translate.onLangChange.pipe(map(event => event.lang)), {
    initialValue: this.translate.getCurrentLang(),
  });
  /** The app's language puts the chrome on the right or left; the field's own `lang` does not. */
  protected readonly controlsRight = computed(() =>
    chromeOnRight(this.appLang(), document.documentElement)
  );
  /** The field's kind in the app's language; signers know an image field as their initials. */
  private readonly typeName = computed(() => {
    this.lang();
    const type = this.field().type;
    const typeKey =
      this.look().mode === PdfFieldLayerMode.Approval && type === FieldType.Image
        ? FIELD_TYPE_LABEL[FieldType.Initials]
        : FIELD_TYPE_LABEL[type];
    return typeKey ? String(this.translate.instant(typeKey)) : String(type);
  });

  /** Kind, label and owner, so a screen reader can tell placed fields apart. */
  protected readonly accessibleName = computed(() => {
    this.lang();
    const field = this.field();
    const state = this.signerState() ?? (this.editRequired() ? PdfSignerFieldState.Required : null);
    return fieldAccessibleName(
      this.typeName(),
      field.description,
      this.look().owner?.name,
      state ? String(this.translate.instant(SIGNER_STATE_KEY[state])) : null,
      this.look().mode === PdfFieldLayerMode.Edit && typeof field.page === 'number'
        ? String(this.translate.instant('PDF_EDITOR_FIELD_ON_PAGE', { n: field.page + 1 }))
        : null
    );
  });

  protected readonly dash = FIELD_DASH.join(' ');
  protected readonly settingsIcon = 'assets/images/icons/settings-pdf.svg';
  protected readonly deleteIcon = 'assets/images/icons/delete-pdf.svg';
  protected readonly rotateIcon = '/assets/images/icons/rotate-right.svg';
  private readonly natural = signal<{ width: number; height: number } | undefined>(undefined);

  /** The field's own corner, edge and opacity, over the editor's defaults. */
  protected readonly appearance = computed(() => appearanceOf(this.field()));
  protected readonly vars = computed(() => appearanceVars(this.appearance()));

  private readonly baseView = computed<PdfFieldView>(() =>
    applyAppearance(
      buildPdfFieldView(
        this.field(),
        this.lang(),
        undefined,
        this.natural(),
        this.pageWidth() > 0 ? this.pageWidth() - (this.field().position?.x ?? 0) : undefined
      ),
      this.appearance()
    )
  );

  protected readonly view = computed<PdfFieldView & { groupFill?: string | null }>(() => {
    const base = this.baseView();
    return this.look().mode === PdfFieldLayerMode.Approval
      ? applyApprovalLook(base, this.field(), this.look())
      : base;
  });

  protected readonly gear = computed<PdfFieldGear | null>(() => {
    const look = this.look();
    return look.mode === PdfFieldLayerMode.Approval && look.focused && look.showGear
      ? gearFor(this.view(), this.field())
      : null;
  });

  protected readonly tag = computed<PdfFieldTag | null>(() =>
    this.look().mode === PdfFieldLayerMode.Approval
      ? signHereTag(this.view(), this.field(), this.lang())
      : null
  );

  /**
   * The tag follows the zoom but stays readable: 10 to 13px on screen. The scene it sits in is
   * scaled by the zoom, so the size is given in page units.
   */
  protected readonly tagFontSize = computed(() => {
    const zoom = this.zoom() || 1;
    return Math.min(13, Math.max(10, 10 * zoom)) / zoom;
  });

  /** The words of the redesigned tag: sign or initial, for an empty field only. */
  protected readonly tagLabel = computed(() => {
    const tag = this.tag();
    if (!tag) return null;
    return tag.src.includes('Sign here') ? 'WORD_EDITOR_SIGN_HERE' : 'APPROVAL_FIELD_INITIAL_HERE';
  });

  /** Pictures keep their proportions while the signer resizes them, so only their corners pull. */
  protected readonly dirs = computed(() =>
    this.look().mode === PdfFieldLayerMode.Approval && this.look().cornersOnly
      ? RESIZE_DIRS.filter(dir => dir.length === 2)
      : RESIZE_DIRS
  );

  /** The picked field's toolbar opens toward the page's middle, so it stays on the page. */
  protected readonly arrangeBarAtEnd = computed(() => {
    const width = this.pageWidth();
    const field = this.field();
    if (!width || !field.position || !field.size) return this.controlsRight();
    return field.position.x + field.size.width / 2 > width / 2;
  });

  /** Approval: the field the signer picked to move or resize, with its small toolbar. */
  protected readonly arrangeBar = computed(() => {
    const look = this.look();
    return (
      look.mode === PdfFieldLayerMode.Approval &&
      look.interactive &&
      look.selected &&
      (!!look.controls.move || look.controls.resize)
    );
  });
  protected readonly editFocusable = computed(() => {
    const look = this.look();
    return look.mode === PdfFieldLayerMode.Edit && look.interactive;
  });
  protected readonly tabIndexValue = computed(() => {
    if (this.arrangeBar() || this.arrangeHintKey()) return 0;
    if (!this.editFocusable()) return null;
    return this.tabStop() ? 0 : -1;
  });
  protected readonly editIcon = '/assets/images/icons/mra-pen.svg';
  protected readonly moveIcon = '/assets/images/icons/mra-move.svg';
  protected readonly resetIcon = '/assets/images/icons/mra-undo.svg';
  protected readonly barIconSize = { width: '16', height: '16' };

  /** The signer's own field, while the host offers inline entry: it is drawn as a named box. */
  protected readonly ownInline = computed(
    () =>
      !!this.inlineTextEntry() &&
      this.look().mode === PdfFieldLayerMode.Approval &&
      String(this.field().isApproval) === 'true'
  );

  /** Where a field stands for the signer; null outside a signing host that offers inline entry. */
  protected readonly signerState = computed<PdfSignerFieldState | null>(() =>
    this.inlineTextEntry() && this.look().mode === PdfFieldLayerMode.Approval
      ? signerFieldState(this.field())
      : null
  );

  /** Editing: a required field shows a small mark on the page, as it does for the signer. */
  protected readonly editRequired = computed(
    () => this.look().mode === PdfFieldLayerMode.Edit && !!this.field().required
  );

  protected readonly boxIcon = computed(() => {
    const icon = INLINE_FIELD_ICON[String(this.field().type)];
    return icon ? `/assets/images/icons/${icon}.svg` : null;
  });
  protected readonly doneIcon = INLINE_FIELD_DONE_ICON;
  protected readonly boxIconSize = { width: '1.2em', height: '1.2em' };

  /** A text field, typed where it sits on the page. */
  protected readonly typing = computed(
    () =>
      this.ownInline() &&
      !this.inlineTextEntry()?.readOnly &&
      this.look().interactive &&
      INLINE_TEXT_FIELD_TYPES.has(String(this.field().type))
  );

  /** Drawn as a named box rather than the editor's outline: text fields and the dates beside them. */
  protected readonly boxed = computed(
    () =>
      this.ownInline() &&
      (INLINE_TEXT_FIELD_TYPES.has(String(this.field().type)) ||
        INLINE_DATE_FIELD_TYPES.has(String(this.field().type)))
  );

  /** A signature, initial or stamp in the same box; its image is drawn over it. */
  protected readonly imageBoxed = computed(
    () => this.ownInline() && INLINE_IMAGE_FIELD_TYPES.has(String(this.field().type))
  );

  /** The name the box shows before its value: the sender's label, else the field type. */
  protected readonly boxName = computed(() => {
    const field = this.field();
    if (field.defaultLabel) return String(field.defaultLabel);
    if (this.imageBoxed()) {
      const promptKey = BOX_PROMPT_KEY[String(field.type)];
      if (promptKey) return String(this.translate.instant(promptKey));
    }
    return this.typeName();
  });

  /** Approval: the signer may resize this field, so the current one shows its handles. */
  protected readonly signerHandles = computed(() => {
    const look = this.look();
    return (
      look.mode === PdfFieldLayerMode.Approval &&
      look.interactive &&
      (look.focused || look.selected || this.hovered()) &&
      look.controls.resize
    );
  });

  /** A mouse is over the field; a finger never hovers, so it does not count. */
  private readonly hovered = signal(false);

  /** Approval: what the sender lets the signer do with this field's box. */
  private readonly arrangeRights = computed(() => {
    const look = this.look();
    const live = look.mode === PdfFieldLayerMode.Approval && look.interactive;
    return { move: live && !!look.controls.move, resize: live && look.controls.resize };
  });

  /** Approval: the grip a movable field is dragged by. */
  protected readonly moveGrip = computed(() => this.arrangeRights().move);

  /** Approval: tells a screen reader that the field can be moved or resized, and with which keys. */
  protected readonly arrangeHintKey = computed(() => {
    const { move, resize } = this.arrangeRights();
    if (move && resize) return 'MRA_FIELD_CAN_MOVE_RESIZE';
    if (move) return 'MRA_FIELD_CAN_MOVE';
    return resize ? 'MRA_FIELD_CAN_RESIZE' : null;
  });
  protected readonly arrangeHintId = computed(
    () => `pdf-field-arrange-${this.key().replace(/\s+/g, '-')}`
  );

  /** The signer's empty own field: whether it is required or optional, as a small tag. */
  protected readonly stateTagKey = computed(() => {
    const state = this.signerState();
    return (this.boxed() || this.imageBoxed()) &&
      (state === PdfSignerFieldState.Required || state === PdfSignerFieldState.Optional)
      ? SIGNER_STATE_KEY[state]
      : null;
  });

  /** The field the guide points at: its kind and its place among the signer's fields. */
  /** A field at the top of its page has no room above it, so its focus label goes under it. */
  protected readonly chipBelow = computed(
    () => (this.field().position?.y ?? 0) < 40 && !this.field().rotation
  );

  protected readonly focusChip = computed(() => {
    const look = this.look();
    const position = look.position;
    if (look.mode !== PdfFieldLayerMode.Approval || !this.ownInline()) return null;
    if (!look.focused && !look.selected && !this.hovered()) return null;
    const name = this.typeName();
    return look.focused && position
      ? { name, index: position.index, total: position.total }
      : { name, index: null, total: null };
  });

  protected readonly boxValue = computed(() => String(this.field().defaultValue ?? '').trim());

  /** Text sized to the field's height, in page points. */
  protected readonly boxText = computed(() => {
    const { height } = this.view().bounds;
    return {
      fontSize: Math.min(11, Math.max(6, height * 0.6)),
      radius: Math.min(8, Math.max(2, height * 0.15)),
    };
  });

  protected readonly placeholder = computed(() =>
    this.typing() ? (this.inlineTextEntry()?.placeholder(this.field()) ?? '') : ''
  );

  protected readonly inlineError = signal<InlineTextEntryError | null>(null);

  protected commitInline(input: HTMLInputElement): void {
    const entry = this.inlineTextEntry();
    if (!entry) return;
    const value = input.value.trim();
    if (value === String(this.field().defaultValue ?? '').trim()) {
      this.inlineError.set(null);
      return;
    }
    this.inlineError.set(entry.commit(this.field(), value));
  }

  protected readonly previewTransform = computed(() => {
    const p = this.preview();
    return p ? `translate(${p.dx}px, ${p.dy}px)` : null;
  });

  protected readonly previewScale = computed(() => this.preview()?.scale ?? 1);

  /** The field's turn in degrees, live while the handle is dragged. */
  protected readonly turn = computed(() => {
    const field = this.field();
    return isRotatable(field.type) ? (this.preview()?.rotation ?? rotationOf(field)) : 0;
  });

  /** The field's upright box in page points, grown live while its grip is dragged. */
  protected readonly box = computed<PdfRect>(() => {
    const bounds = this.view().bounds;
    const scale = this.previewScale();
    if (scale === 1) return bounds;
    const grown = { ...bounds, width: bounds.width * scale, height: bounds.height * scale };
    return turnedResize(bounds, grown, this.turn());
  });

  /**
   * Where the signing page's "larger fields" option grows this field from, and how far it may go,
   * so an enlarged field stays on its page: a field at the page's right edge grows leftwards.
   */
  protected readonly enlargeFrom = computed(() => {
    if (this.look().mode !== 'approval') return null;
    const fit = enlargeWithinPage(this.box(), this.pageWidth(), this.pageHeight());
    const limit = this.enlargeLimit();
    if (!fit || limit === null || !Number.isFinite(limit)) return fit;
    return { ...fit, max: Number(Math.max(1, Math.min(fit.max, limit)).toFixed(3)) };
  });

  protected readonly sceneTransform = computed(() => `scale(${this.zoom() * this.previewScale()})`);

  /** Content, outline, grip and handles turn together around the field's centre. */
  protected readonly frameTransform = computed(() => {
    const turn = this.turn();
    return turn ? `rotate(${turn}deg)` : null;
  });

  protected readonly handleSide = computed(() => turnHandleSide(this.turn()));

  /** The colour of the field's own controls: its border, else its outline, else its owner. */
  protected readonly accent = computed(
    () =>
      this.field().formatting?.borderColor ||
      this.view().boxes[0]?.stroke ||
      this.look().owner?.color ||
      null
  );

  /**
   * The settings row needs about this much room on screen. A field too close to the page's far
   * edge hangs the row from its other edge, so the recipient's name is not cut off by the page.
   */
  protected readonly chromeAtEnd = computed(() => {
    const pageWidth = this.pageWidth();
    const field = this.field();
    if (!pageWidth || !field.position || !field.size) return false;
    const zoom = this.zoom();
    const room = this.controlsRight()
      ? (field.position.x + field.size.width) * zoom
      : (pageWidth - field.position.x) * zoom;
    return room < CHROME_ROW_ROOM_PX;
  });

  /** Moves the settings row from the upright box to the top and start edge of the turned one. */
  protected readonly chromeShift = computed(() => {
    const { width, height } = this.box();
    const zoom = this.zoom();
    const around = turnedBounds(width, height, this.turn());
    return {
      lift: ((around.height - height) * zoom) / 2,
      inset: ((width - around.width) * zoom) / 2,
    };
  });

  constructor() {
    effect(() => {
      const { defaultValue: value, type } = this.field();
      if (!IMAGE_VALUE_FIELD_TYPES.has(type) || typeof value !== 'string' || !value) {
        this.natural.set(undefined);
        return;
      }
      const isSvg = !!(this.field() as FieldInterfaceNew & { isSVG?: boolean }).isSVG;
      void naturalSizeOf(value, isSvg).then(size => this.natural.set(size));
    });
  }

  protected onFieldDown(event: PointerEvent): void {
    const look = this.look();
    if (!look.interactive && !look.locked) return;
    this.fieldDown.emit(event);
  }

  protected onKeyDown(event: KeyboardEvent): void {
    if (event.target !== this.host) return;
    if (this.arrangeBar() || this.arrangeHintKey()) this.arrangeKey.emit(event);
    else if (this.editFocusable()) this.editKey.emit(event);
  }

  protected onHover(event: PointerEvent, over: boolean): void {
    if (event.pointerType === 'mouse') this.hovered.set(over);
  }

  protected onArrangeAction(action: 'edit' | 'reset', event: MouseEvent): void {
    event.stopPropagation();
    this.arrangeAction.emit(action);
  }

  protected resizeControl(dir: ResizeDir): PdfFieldControl {
    return `resize-${dir}`;
  }

  protected onControlDown(control: PdfFieldControl, event: PointerEvent): void {
    event.stopPropagation();
    this.controlDown.emit({ control, event });
  }

  protected dashOf(box: ViewBox): string | null {
    if (box.dashArray !== undefined) return box.dashArray === 'none' ? null : box.dashArray;
    return box.dashed ? this.dash : null;
  }

  protected boxTransform(box: ViewBox): string {
    const { x, y } = this.view().bounds;
    return `translate(${box.x - x} ${box.y - y})`;
  }

  protected tickPoints(points: Array<[number, number]>): string {
    const { x, y } = this.view().bounds;
    return points.map(([px, py]) => `${px - x},${py - y}`).join(' ');
  }

  protected trianglePoints(t: { x: number; y: number; width: number; height: number }): string {
    const { x, y } = this.view().bounds;
    const left = t.x - x;
    const top = t.y - y;
    return `${left},${top} ${left + t.width},${top} ${left + t.width / 2},${top + t.height}`;
  }

  protected imageSrc(src: string, isSvg: boolean): string {
    return isSvg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}` : src;
  }
}
