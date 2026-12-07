import { TranslationKey } from '../../core/i18n/translation-key';
import {
  MARK_PREFIX,
  MORE_SYMBOLS,
  ParagraphAlign,
  TODAY,
} from '../../core/enums/editor-action.enum';
import { FORMAT_MARKS } from '../../engine/special-chars';
import { ZOOM_FIT } from '../../core/services/editor-session/constants/editor-session-types.constants';
import { ZoomLevel } from '../../core/services/editor-session/types/editor-session.types';
import { DropdownOption } from '../../shared/ui/dropdown/dropdown.types';
import { IconName } from '../../shared/ui/icon/icon-name.enum';
import { PlaceholderGroup } from './models/editor.model';
import { Translate } from './types/editor.types';
import { EffectPreset } from '../../engine/text-effects';
import { SpacingPreset, StyleSet } from '../../engine/style-sets';
import { DesignChoice, HyphenationAction } from '../../core/enums/design.enum';
import { options, withShortcuts } from './editor-options.util';

const PARTY_FIELDS: [string, TranslationKey][] = [
  ['name', 'WORD_EDITOR_NAME'],
  ['id', 'WORD_EDITOR_PH_ID'],
  ['cr', 'WORD_EDITOR_PH_CR'],
  ['address', 'WORD_EDITOR_PH_ADDRESS'],
  ['email', 'WORD_EDITOR_PH_EMAIL'],
  ['mobile', 'WORD_EDITOR_PH_MOBILE'],
];

/** Common contract fields, grouped, for inserting without typing their names. */
export function businessPlaceholders(t: Translate): PlaceholderGroup[] {
  return [
    {
      group: t('WORD_EDITOR_PH_GROUP_CONTRACT'),
      items: options(t, [
        ['contract.number', 'WORD_EDITOR_PH_CONTRACT_NUMBER'],
        ['contract.date', 'WORD_EDITOR_PH_CONTRACT_DATE'],
        ['contract.start_date', 'WORD_EDITOR_PH_START_DATE'],
        ['contract.end_date', 'WORD_EDITOR_PH_END_DATE'],
        ['contract.value', 'WORD_EDITOR_PH_CONTRACT_VALUE'],
        ['contract.city', 'WORD_EDITOR_PH_CITY'],
      ]),
    },
    {
      group: t('WORD_EDITOR_PH_GROUP_FIRST_PARTY'),
      items: options(
        t,
        PARTY_FIELDS.map(([k, label]) => [`first_party.${k}`, label])
      ),
    },
    {
      group: t('WORD_EDITOR_PH_GROUP_SECOND_PARTY'),
      items: options(
        t,
        PARTY_FIELDS.map(([k, label]) => [`second_party.${k}`, label])
      ),
    },
    {
      group: t('WORD_EDITOR_PH_GROUP_PAYMENTS'),
      items: options(t, [
        ['#payments', 'WORD_EDITOR_PH_PAYMENTS_START'],
        ['amount', 'WORD_EDITOR_PH_AMOUNT'],
        ['due', 'WORD_EDITOR_PH_DUE'],
        ['/payments', 'WORD_EDITOR_PH_PAYMENTS_END'],
      ]),
    },
  ];
}

export function placeholderOptions(groups: PlaceholderGroup[], t: Translate): DropdownOption[] {
  return groups.flatMap(g =>
    g.items.map(i => ({
      value: i.value,
      label: t('WORD_EDITOR_PH_OPTION', { group: g.group, label: i.label }),
    }))
  );
}

export function lineOptions(t: Translate): DropdownOption<number>[] {
  return [
    { value: 1, label: t('WORD_EDITOR_LINE_SINGLE') },
    { value: 1.15, label: '1.15' },
    { value: 1.5, label: '1.5' },
    { value: 2, label: t('WORD_EDITOR_LINE_DOUBLE') },
  ];
}

/** Alignments with their keys; Ctrl+L and Ctrl+R name the side, so they swap in right-to-left paragraphs. */
export function alignOptions(t: Translate, rtl = false): DropdownOption[] {
  return withShortcuts(
    options(t, [
      [ParagraphAlign.Start, 'WORD_EDITOR_ALIGN_START'],
      [ParagraphAlign.Center, 'WORD_EDITOR_ALIGN_CENTER'],
      [ParagraphAlign.End, 'WORD_EDITOR_ALIGN_END'],
      [ParagraphAlign.Both, 'WORD_EDITOR_ALIGN_BOTH'],
    ]),
    {
      [ParagraphAlign.Start]: rtl ? 'Ctrl+R' : 'Ctrl+L',
      [ParagraphAlign.Center]: 'Ctrl+E',
      [ParagraphAlign.End]: rtl ? 'Ctrl+L' : 'Ctrl+R',
      [ParagraphAlign.Both]: 'Ctrl+J',
    }
  );
}

/** Word's highlight colours that read well on paper (w:highlight values), then No highlight. */
export function highlightOptions(t: Translate): DropdownOption[] {
  return options(t, [
    ['yellow', 'WORD_EDITOR_HIGHLIGHT_YELLOW'],
    ['green', 'WORD_EDITOR_HIGHLIGHT_GREEN'],
    ['cyan', 'WORD_EDITOR_HIGHLIGHT_CYAN'],
    ['magenta', 'WORD_EDITOR_HIGHLIGHT_PINK'],
    ['lightGray', 'WORD_EDITOR_HIGHLIGHT_GRAY'],
    ['', 'WORD_EDITOR_HIGHLIGHT_NONE'],
  ]);
}

/** Characters contracts use that keyboards lack, each shown before its name, then today's date. */
export function symbolOptions(t: Translate): DropdownOption[] {
  const list: [string, TranslationKey][] = [
    ['§', 'WORD_EDITOR_SYMBOL_SECTION'],
    ['¶', 'WORD_EDITOR_SYMBOL_PARAGRAPH'],
    ['©', 'WORD_EDITOR_SYMBOL_COPYRIGHT'],
    ['®', 'WORD_EDITOR_SYMBOL_REGISTERED'],
    ['™', 'WORD_EDITOR_SYMBOL_TRADEMARK'],
    ['°', 'WORD_EDITOR_SYMBOL_DEGREE'],
    ['±', 'WORD_EDITOR_SYMBOL_PLUS_MINUS'],
    ['×', 'WORD_EDITOR_SYMBOL_TIMES'],
    ['÷', 'WORD_EDITOR_SYMBOL_DIVIDE'],
    ['—', 'WORD_EDITOR_SYMBOL_DASH'],
    ['…', 'WORD_EDITOR_SYMBOL_ELLIPSIS'],
    ['✓', 'WORD_EDITOR_SYMBOL_CHECK'],
    ['﷼', 'WORD_EDITOR_SYMBOL_RIYAL'],
  ];
  return [
    ...list.map(([value, key]) => ({ value, label: `${value} ${t(key)}` })),
    {
      value: TODAY,
      label: t('WORD_EDITOR_INSERT_TODAY'),
      icon: 'calendar' as const,
      testId: 'symbol-today',
    },
    {
      value: MORE_SYMBOLS,
      label: t('WORD_EDITOR_SPECIAL_MENU'),
      icon: 'text' as const,
      testId: 'symbol-more',
    },
    ...FORMAT_MARKS.map(m => ({
      value: MARK_PREFIX + (m.char.codePointAt(0) ?? 0).toString(16),
      label: t(m.key as TranslationKey),
      testId: 'symbol-mark-' + (m.char.codePointAt(0) ?? 0).toString(16),
    })),
  ];
}

export function zoomOptions(t: Translate): DropdownOption<ZoomLevel>[] {
  return [
    { value: ZOOM_FIT, label: t('WORD_EDITOR_ZOOM_FIT_WIDTH') },
    ...[0.5, 0.75, 1, 1.25, 1.5].map(v => ({ value: v, label: `${v * 100}%` })),
  ];
}

/** Word's underline styles (w:u values), then the underline colour as `color:` values. */
export function underlineOptions(t: Translate): DropdownOption[] {
  return [
    ...options(t, [
      ['single', 'WORD_EDITOR_UNDERLINE_SINGLE'],
      ['double', 'WORD_EDITOR_UNDERLINE_DOUBLE'],
      ['thick', 'WORD_EDITOR_UNDERLINE_THICK'],
      ['dotted', 'WORD_EDITOR_UNDERLINE_DOTTED'],
      ['dash', 'WORD_EDITOR_UNDERLINE_DASHED'],
      ['dotDash', 'WORD_EDITOR_UNDERLINE_DOT_DASH'],
      ['wave', 'WORD_EDITOR_UNDERLINE_WAVY'],
      ['words', 'WORD_EDITOR_UNDERLINE_WORDS'],
      ['none', 'WORD_EDITOR_UNDERLINE_NONE'],
    ]).map(o => ({ ...o, testId: `underline-${o.value}` })),
    ...options(t, [
      ['color:auto', 'WORD_EDITOR_UNDERLINE_COLOR_AUTO'],
      ['color:FF0000', 'WORD_EDITOR_UNDERLINE_COLOR_RED'],
      ['color:2F5496', 'WORD_EDITOR_UNDERLINE_COLOR_BLUE'],
      ['color:538135', 'WORD_EDITOR_UNDERLINE_COLOR_GREEN'],
      ['color:C55A11', 'WORD_EDITOR_UNDERLINE_COLOR_ORANGE'],
    ]).map(o => ({
      ...o,
      icon: IconName.Color,
      label: t('WORD_EDITOR_UNDERLINE_COLOR_ITEM', { color: o.label }),
    })),
  ];
}

export function textEffectOptions(t: Translate): DropdownOption<EffectPreset>[] {
  return options(t, [
    [EffectPreset.OutlineDark, 'WORD_EDITOR_EFFECT_OUTLINE_DARK'],
    [EffectPreset.OutlineBlue, 'WORD_EDITOR_EFFECT_OUTLINE_BLUE'],
    [EffectPreset.Hollow, 'WORD_EDITOR_EFFECT_HOLLOW'],
    [EffectPreset.Shadow, 'WORD_EDITOR_EFFECT_SHADOW'],
    [EffectPreset.ShadowSoft, 'WORD_EDITOR_EFFECT_SHADOW_SOFT'],
    [EffectPreset.GlowBlue, 'WORD_EDITOR_EFFECT_GLOW_BLUE'],
    [EffectPreset.GlowGold, 'WORD_EDITOR_EFFECT_GLOW_GOLD'],
    [EffectPreset.Clear, 'WORD_EDITOR_EFFECT_CLEAR'],
  ]).map(o => ({ ...o, testId: `effect-${o.value}` }));
}

/** Light page colours that keep black text readable (RRGGBB), then No Color, Fill Effects and Page Borders. */
export function pageColorOptions(t: Translate): DropdownOption[] {
  return options(t, [
    ['FFFFFF', 'WORD_EDITOR_PAGE_COLOR_WHITE'],
    ['FFF8E7', 'WORD_EDITOR_PAGE_COLOR_CREAM'],
    ['F2F2F2', 'WORD_EDITOR_PAGE_COLOR_GRAY'],
    ['DEEAF6', 'WORD_EDITOR_PAGE_COLOR_BLUE'],
    ['E2EFD9', 'WORD_EDITOR_PAGE_COLOR_GREEN'],
    ['FFF2CC', 'WORD_EDITOR_PAGE_COLOR_YELLOW'],
    ['FBE4D5', 'WORD_EDITOR_PAGE_COLOR_PEACH'],
    ['', 'WORD_EDITOR_PAGE_COLOR_NONE'],
  ])
    .map(o => ({ ...o, testId: `page-color-${o.value || 'none'}` }))
    .concat(
      { value: DesignChoice.FillEffects, label: t('WORD_EDITOR_FILL_EFFECTS_MENU'), testId: 'page-color-fill-effects' },
      { value: DesignChoice.PageBorders, label: t('WORD_EDITOR_PAGE_BORDERS_MENU'), testId: 'page-color-page-borders' }
    );
}

/** The style sets by name, without the entries that open a dialog. */
export function styleSetChoices(t: Translate): DropdownOption<StyleSet>[] {
  return options(t, [
    [StyleSet.Classic, 'WORD_EDITOR_STYLE_SET_CLASSIC'],
    [StyleSet.Modern, 'WORD_EDITOR_STYLE_SET_MODERN'],
    [StyleSet.FormalArabic, 'WORD_EDITOR_STYLE_SET_FORMAL_ARABIC'],
    [StyleSet.Compact, 'WORD_EDITOR_STYLE_SET_COMPACT'],
    [StyleSet.Elegant, 'WORD_EDITOR_STYLE_SET_ELEGANT'],
    [StyleSet.Basic, 'WORD_EDITOR_STYLE_SET_BASIC'],
    [StyleSet.Lines, 'WORD_EDITOR_STYLE_SET_LINES'],
    [StyleSet.Shaded, 'WORD_EDITOR_STYLE_SET_SHADED'],
    [StyleSet.Centered, 'WORD_EDITOR_STYLE_SET_CENTERED'],
    [StyleSet.Casual, 'WORD_EDITOR_STYLE_SET_CASUAL'],
  ]).map(o => ({ ...o, testId: `style-set-${o.value}` }));
}

export function styleSetOptions(t: Translate): DropdownOption<StyleSet | DesignChoice>[] {
  return [
    ...styleSetChoices(t),
    { value: DesignChoice.Gallery, label: t('WORD_EDITOR_STYLE_SET_GALLERY'), icon: 'styleSet', testId: 'style-set-gallery' },
    { value: DesignChoice.Themes, label: t('WORD_EDITOR_THEME_MENU'), icon: 'palette', testId: 'style-set-themes' },
    { value: DesignChoice.SetDefault, label: t('WORD_EDITOR_DESIGN_SET_DEFAULT'), icon: 'check', testId: 'style-set-default' },
    { value: DesignChoice.ClearDefault, label: t('WORD_EDITOR_DESIGN_CLEAR_DEFAULT'), testId: 'style-set-clear-default' },
    { value: DesignChoice.Improve, label: t('WORD_EDITOR_IMPROVE_MENU'), icon: 'brush', testId: 'style-set-improve' },
  ];
}

export function spacingOptions(t: Translate): DropdownOption<SpacingPreset | DesignChoice>[] {
  return [...spacingChoices(t), { value: DesignChoice.Custom, label: t('WORD_EDITOR_SPACING_CUSTOM'), icon: 'settings', testId: 'spacing-custom' }];
}

/** The paragraph spacing presets by name, without the entry that opens the dialog. */
export function spacingChoices(t: Translate): DropdownOption<SpacingPreset>[] {
  return options(t, [
    [SpacingPreset.None, 'WORD_EDITOR_SPACING_NONE'],
    [SpacingPreset.Compact, 'WORD_EDITOR_SPACING_COMPACT'],
    [SpacingPreset.Tight, 'WORD_EDITOR_SPACING_TIGHT'],
    [SpacingPreset.Open, 'WORD_EDITOR_SPACING_OPEN'],
    [SpacingPreset.Relaxed, 'WORD_EDITOR_SPACING_RELAXED'],
    [SpacingPreset.Double, 'WORD_EDITOR_SPACING_DOUBLE'],
  ]).map(o => ({ ...o, testId: `spacing-${o.value}` }));
}

export function hyphenationOptions(t: Translate): DropdownOption<HyphenationAction>[] {
  return [
    ...options(t, [
      [HyphenationAction.Auto, 'WORD_EDITOR_HYPHEN_AUTO'],
      [HyphenationAction.None, 'WORD_EDITOR_HYPHEN_NONE'],
    ]),
    {
      value: HyphenationAction.Optional,
      label: t('WORD_EDITOR_HYPHEN_OPTIONAL'),
      shortcut: 'Ctrl+-',
    },
    ...options(t, [
      [HyphenationAction.Manual, 'WORD_EDITOR_HYPHEN_MANUAL'],
      [HyphenationAction.Options, 'WORD_EDITOR_HYPHEN_OPTIONS'],
    ]),
  ].map(o => ({ ...o, testId: `hyphen-${o.value}` }));
}

export * from './editor-insert.options';

export * from './editor-menu.options';
export * from './constants/editor-menu.constants';
export * from './models/editor-menu.model';
