import { computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { PdfTextService } from '../../services/text/pdf-text.service';
import { listKindOf, textDirection, type TextAlign, TextCase, TextDir } from '../../pdf-text-edit';
import { DEFAULT_TEXT_STYLE, LINE_HEIGHTS, TEXT_FONTS, TEXT_SIZES } from '../../constants/text-edit.constants';
import { type TextFontKey } from '../../types/text-edit-text-font-key.types';
import { type TextStyle } from '../../models/text-edit-text-style.model';
import { styleAt } from '../../pdf-text-runs';
import { type RunStyleState } from '../../types/text-runs-run-style-state.types';
import type { PdfSelectOption } from '../../types/pdf-select.types';
import { TextFlag } from '../../enums/text-flag.enum';
import { ListKind } from '../../enums/list-kind.enum';
import { PARAGRAPH_GAPS, CLAUSE_STYLES } from '../../constants/format-bar.constants';
import { ClauseStyle } from '../../enums/format-bar-clause-style.enum';

const MAX_TEXT_SIZE = 144;

const TOGGLES = [
  { key: TextFlag.Bold, icon: 'format_bold', label: 'PDF_EDITOR_TEXT_BOLD', keys: ' (Ctrl+B)' },
  {
    key: TextFlag.Italic,
    icon: 'format_italic',
    label: 'PDF_EDITOR_TEXT_ITALIC',
    keys: ' (Ctrl+I)',
  },
  {
    key: TextFlag.Underline,
    icon: 'format_underlined',
    label: 'PDF_EDITOR_TEXT_UNDERLINE',
    keys: ' (Ctrl+U)',
  },
  { key: TextFlag.Strike, icon: 'strikethrough_s', label: 'PDF_EDITOR_TEXT_STRIKE', keys: '' },
] as const;

const CASES: readonly { key: TextCase; label: string }[] = [
  { key: TextCase.Sentence, label: 'PDF_EDITOR_TEXT_CASE_SENTENCE' },
  { key: TextCase.Lower, label: 'PDF_EDITOR_TEXT_CASE_LOWER' },
  { key: TextCase.Upper, label: 'PDF_EDITOR_TEXT_CASE_UPPER' },
  { key: TextCase.Title, label: 'PDF_EDITOR_TEXT_CASE_TITLE' },
];

/**
 * What the format bar and the ribbon's text groups share: the formatting of the selected box as
 * signals, the option lists, and the steps that change it. Call it in an injection context.
 */
export function useTextFormat() {
  const text = inject(PdfTextService);
  const translate = inject(TranslateService);
  const lang = toSignal(translate.onLangChange, { initialValue: null });

  const box = text.selected;
  const style = computed<TextStyle>(() => box()?.style ?? text.lastStyle() ?? DEFAULT_TEXT_STYLE);
  const chars = computed<RunStyleState>(() => text.runState() ?? styleAt([], 0, 0, style()));
  const rtl = computed(() => {
    const b = box();
    return b ? textDirection(b.text, b.style.dir) === 'rtl' : false;
  });
  const aligns = computed(() => {
    const flip = rtl();
    return [
      {
        key: 'start' as TextAlign,
        icon: flip ? 'format_align_right' : 'format_align_left',
        label: 'PDF_EDITOR_TEXT_ALIGN_START',
      },
      {
        key: 'center' as TextAlign,
        icon: 'format_align_center',
        label: 'PDF_EDITOR_TEXT_ALIGN_CENTER',
      },
      {
        key: 'end' as TextAlign,
        icon: flip ? 'format_align_left' : 'format_align_right',
        label: 'PDF_EDITOR_TEXT_ALIGN_END',
      },
      {
        key: 'justify' as TextAlign,
        icon: 'format_align_justify',
        label: 'PDF_EDITOR_TEXT_ALIGN_JUSTIFY',
      },
    ];
  });
  const highlightValue = computed(() => {
    const highlight = chars().highlight;
    return highlight && highlight !== 'mixed' ? highlight : '#fff176';
  });
  const dirLabel = computed(() => {
    const dir = style().dir;
    return dir === 'auto'
      ? 'PDF_EDITOR_TEXT_DIR_AUTO'
      : dir === 'rtl'
        ? 'PDF_EDITOR_TEXT_DIR_RTL'
        : 'PDF_EDITOR_TEXT_DIR_LTR';
  });
  const fontOptions = computed<PdfSelectOption<TextFontKey>[]>(() => {
    lang();
    return TEXT_FONTS.map(f => ({
      value: f.key,
      label: translate.instant(f.label),
      font: f.family || undefined,
    }));
  });

  const set = (change: Partial<TextStyle>): void => text.setStyle(change);

  return {
    text,
    box,
    style,
    chars,
    rtl,
    aligns,
    highlightValue,
    dirLabel,
    fontOptions,
    list: computed(() => listKindOf(box()?.text ?? '')),
    alignIcon: computed(
      () => aligns().find(a => a.key === style().align)?.icon ?? aligns()[0].icon
    ),
    toggles: TOGGLES,
    cases: CASES,
    clauseStyles: CLAUSE_STYLES,
    paragraphGaps: PARAGRAPH_GAPS,
    sizeOptions: TEXT_SIZES.map(s => ({ value: s, label: String(s) })) as PdfSelectOption<number>[],
    lineHeightOptions: LINE_HEIGHTS.map(h => ({
      value: h,
      label: String(h),
    })) as PdfSelectOption<number>[],
    set,

    /** Keeps the caret and selection in the box while a formatting button is pressed. */
    keepFocus(event: MouseEvent): void {
      text.rememberCaret();
      event.preventDefault();
    },
    flip: (key: TextFlag): void => text.toggleFlag(key),
    setSize(value: string, input?: HTMLInputElement): void {
      const size = Number(value);
      if (value.trim() !== '' && size >= 4 && size <= MAX_TEXT_SIZE) {
        set({ size });
        return;
      }
      if (input) {
        const shown = chars().size;
        input.value = shown === 'mixed' ? '' : String(shown);
      }
    },
    step(key: 'size' | 'letterSpacing', delta: number): void {
      const now = style();
      if (key === 'size') {
        const sizes = [...TEXT_SIZES] as number[];
        const shown = chars().size;
        const from = typeof shown === 'number' ? shown : now.size;
        const next =
          delta > 0
            ? Math.min(MAX_TEXT_SIZE, sizes.find(s => s > from) ?? from + 4)
            : ([...sizes].reverse().find(s => s < from) ?? Math.max(4, from - 1));
        set({ size: next });
      } else {
        const shown = chars().letterSpacing;
        const from = typeof shown === 'number' ? shown : now.letterSpacing;
        set({ letterSpacing: Math.max(-2, Math.min(20, Math.round((from + delta) * 2) / 2)) });
      }
    },
    /** Word's indent steps: a quarter inch (18 points) at a time. */
    indent(direction: 1 | -1): void {
      set({ indent: Math.max(0, Math.min(144, (style().indent ?? 0) + direction * 18)) });
    },
    cycleDir(): void {
      const order: TextDir[] = [TextDir.Auto, TextDir.Rtl, TextDir.Ltr];
      set({ dir: order[(order.indexOf(style().dir) + 1) % order.length] });
    },
    /** Applies a clause style to the selected box. */
    clause(kind: ClauseStyle): void {
      const current = listKindOf(box()?.text ?? '');
      switch (kind) {
        case ClauseStyle.Numbered:
          if (current !== ListKind.Number) text.toggleList(ListKind.Number);
          break;
        case ClauseStyle.Bulleted:
          if (current !== ListKind.Bullet) text.toggleList(ListKind.Bullet);
          break;
        case ClauseStyle.Sub:
          set({ indent: Math.min(144, (style().indent ?? 0) + 18) });
          break;
        case ClauseStyle.Main:
          set({ indent: 0 });
          break;
        case ClauseStyle.Plain:
          if (current) text.toggleList(current);
          set({ indent: 0 });
          break;
      }
    },
  };
}
