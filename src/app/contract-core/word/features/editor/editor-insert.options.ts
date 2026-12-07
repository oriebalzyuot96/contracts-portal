import { WrapKind } from '../../engine/objects';
import { TranslationKey } from '../../core/i18n/translation-key';
import {
  InsertAction,
  ObjectAction,
  PageAction,
  QUICK_TABLE_PREFIX,
  ShapeKind,
  TableAction,
  TocAction,
} from '../../core/enums/editor-action.enum';
import { QuickTable } from '../../engine/insert-blocks';
import { FormControlAction } from '../../core/enums/form-control-action.enum';
import { DropdownOption } from '../../shared/ui/dropdown/dropdown.types';
import { Translate } from './types/editor.types';
import { ShapeTextMode } from '../../core/enums/shape-text-mode.enum';
import { options, withShortcuts } from './editor-options.util';

export function tableOptions(t: Translate): DropdownOption[] {
  return options(t, [
    [TableAction.InsertGrid, 'WORD_EDITOR_TABLE_INSERT_GRID'],
    [TableAction.Insert2, 'WORD_EDITOR_TABLE_INSERT_2'],
    [TableAction.Insert3, 'WORD_EDITOR_TABLE_INSERT_3'],
    [TableAction.Insert4, 'WORD_EDITOR_TABLE_INSERT_4'],
    [TableAction.InsertCustom, 'WORD_EDITOR_TABLE_INSERT_CUSTOM'],
    [TableAction.Properties, 'WORD_EDITOR_TABLE_PROPERTIES'],
    [TableAction.RowAbove, 'WORD_EDITOR_TABLE_ROW_ABOVE'],
    [TableAction.RowBelow, 'WORD_EDITOR_TABLE_ROW_BELOW'],
    [TableAction.ColBefore, 'WORD_EDITOR_TABLE_COL_BEFORE'],
    [TableAction.ColAfter, 'WORD_EDITOR_TABLE_COL_AFTER'],
    [TableAction.Merge, 'WORD_EDITOR_TABLE_MERGE'],
    [TableAction.Unmerge, 'WORD_EDITOR_TABLE_UNMERGE'],
    [TableAction.Split, 'WORD_EDITOR_TABLE_SPLIT'],
    [TableAction.Direction, 'WORD_EDITOR_TABLE_DIRECTION'],
    [TableAction.Header, 'WORD_EDITOR_TABLE_HEADER'],
    [TableAction.ShadeGreen, 'WORD_EDITOR_TABLE_SHADE_GREEN'],
    [TableAction.ShadeGrey, 'WORD_EDITOR_TABLE_SHADE_GREY'],
    [TableAction.ShadeNone, 'WORD_EDITOR_TABLE_SHADE_NONE'],
    [TableAction.Borders, 'WORD_EDITOR_TABLE_BORDERS'],
    [TableAction.NoBorders, 'WORD_EDITOR_TABLE_NO_BORDERS'],
    [TableAction.RowDelete, 'WORD_EDITOR_TABLE_ROW_DELETE'],
    [TableAction.ColDelete, 'WORD_EDITOR_TABLE_COL_DELETE'],
    [TableAction.TableDelete, 'WORD_EDITOR_TABLE_DELETE'],
    [TableAction.TextToTable, 'WORD_EDITOR_TEXT_TO_TABLE'],
    [TableAction.TableToText, 'WORD_EDITOR_TABLE_TO_TEXT'],
    [TableAction.Sort, 'WORD_EDITOR_TABLE_SORT'],
    [TableAction.Size, 'WORD_EDITOR_PROPERTIES_TABLE_SIZE'],
    [TableAction.SelectRow, 'WORD_EDITOR_TABLE_SELECT_ROW'],
    [TableAction.SelectColumn, 'WORD_EDITOR_TABLE_SELECT_COLUMN'],
    [TableAction.SelectTable, 'WORD_EDITOR_TABLE_SELECT_TABLE'],
    [TableAction.DistributeColumns, 'WORD_EDITOR_TABLE_DISTRIBUTE_COLUMNS'],
    [TableAction.DistributeRows, 'WORD_EDITOR_TABLE_DISTRIBUTE_ROWS'],
    [TableAction.AutoFit, 'WORD_EDITOR_TABLE_AUTOFIT'],
    [TableAction.AlignStart, 'WORD_EDITOR_TABLE_ALIGN_START'],
    [TableAction.AlignCenter, 'WORD_EDITOR_TABLE_ALIGN_CENTER'],
    [TableAction.AlignEnd, 'WORD_EDITOR_TABLE_ALIGN_END'],
    [TableAction.IndentMore, 'WORD_EDITOR_TABLE_INDENT_MORE'],
    [TableAction.IndentLess, 'WORD_EDITOR_TABLE_INDENT_LESS'],
    [TableAction.HeaderRows, 'WORD_EDITOR_TABLE_HEADER_ROWS'],
    [TableAction.Style, 'WORD_EDITOR_TABLE_STYLE_MENU'],
    [TableAction.CellLook, 'WORD_EDITOR_CELL_LOOK_MENU'],
    [TableAction.TextAcross, 'WORD_EDITOR_TABLE_TEXT_ACROSS'],
    [TableAction.TextDown, 'WORD_EDITOR_TABLE_TEXT_DOWN'],
    [TableAction.TextUp, 'WORD_EDITOR_TABLE_TEXT_UP'],
    [TableAction.RowBreakAllow, 'WORD_EDITOR_TABLE_ROW_BREAK_ALLOW'],
    [TableAction.RowBreakKeep, 'WORD_EDITOR_TABLE_ROW_BREAK_KEEP'],
    [TableAction.SplitTable, 'WORD_EDITOR_TABLE_SPLIT_TABLE'],
    [TableAction.MergeNext, 'WORD_EDITOR_TABLE_MERGE_NEXT'],
    [TableAction.Formula, 'WORD_EDITOR_TABLE_FORMULA'],
    [TableAction.Caption, 'WORD_EDITOR_INSERT_CAPTION'],
  ]);
}

export function shapeOptions(t: Translate): DropdownOption[] {
  return options(t, [
    [ShapeKind.TextBox, 'WORD_EDITOR_SHAPE_TEXTBOX'],
    [ShapeKind.Rect, 'WORD_EDITOR_RECTANGLE'],
    [ShapeKind.RoundRect, 'WORD_EDITOR_SHAPE_ROUND_RECT'],
    [ShapeKind.Ellipse, 'WORD_EDITOR_SHAPE_ELLIPSE'],
    [ShapeKind.Diamond, 'WORD_EDITOR_SHAPE_DIAMOND'],
    [ShapeKind.Triangle, 'WORD_EDITOR_SHAPE_TRIANGLE'],
    [ShapeKind.RightArrow, 'WORD_EDITOR_SHAPE_ARROW'],
    [ShapeKind.Line, 'WORD_EDITOR_SHAPE_LINE'],
    [ShapeKind.Pentagon, 'WORD_EDITOR_SHAPE_PENTAGON'],
    [ShapeKind.Hexagon, 'WORD_EDITOR_SHAPE_HEXAGON'],
    [ShapeKind.Octagon, 'WORD_EDITOR_SHAPE_OCTAGON'],
    [ShapeKind.Parallelogram, 'WORD_EDITOR_SHAPE_PARALLELOGRAM'],
    [ShapeKind.Trapezoid, 'WORD_EDITOR_SHAPE_TRAPEZOID'],
    [ShapeKind.RightTriangle, 'WORD_EDITOR_SHAPE_RIGHT_TRIANGLE'],
    [ShapeKind.Plus, 'WORD_EDITOR_SHAPE_PLUS'],
    [ShapeKind.Star4, 'WORD_EDITOR_SHAPE_STAR4'],
    [ShapeKind.Star5, 'WORD_EDITOR_SHAPE_STAR5'],
    [ShapeKind.Star6, 'WORD_EDITOR_SHAPE_STAR6'],
    [ShapeKind.LeftArrow, 'WORD_EDITOR_SHAPE_LEFT_ARROW'],
    [ShapeKind.UpArrow, 'WORD_EDITOR_SHAPE_UP_ARROW'],
    [ShapeKind.DownArrow, 'WORD_EDITOR_SHAPE_DOWN_ARROW'],
    [ShapeKind.Chevron, 'WORD_EDITOR_SHAPE_CHEVRON'],
    [ShapeKind.Callout, 'WORD_EDITOR_SHAPE_CALLOUT'],
    [ShapeKind.FlowProcess, 'WORD_EDITOR_SHAPE_FLOW_PROCESS'],
    [ShapeKind.FlowDecision, 'WORD_EDITOR_SHAPE_FLOW_DECISION'],
    [ShapeKind.FlowData, 'WORD_EDITOR_SHAPE_FLOW_DATA'],
    [ShapeKind.LineArrow, 'WORD_EDITOR_SHAPE_LINE_ARROW'],
    [ShapeKind.Freeform, 'WORD_EDITOR_SHAPE_FREEFORM'],
  ]);
}

const QUICK_TABLE_LABELS: Record<QuickTable, TranslationKey> = {
  [QuickTable.Calendar]: 'WORD_EDITOR_QUICK_TABLE_CALENDAR',
  [QuickTable.List]: 'WORD_EDITOR_QUICK_TABLE_LIST',
  [QuickTable.Payments]: 'WORD_EDITOR_QUICK_TABLE_PAYMENTS',
  [QuickTable.Parties]: 'WORD_EDITOR_QUICK_TABLE_PARTIES',
  [QuickTable.Matrix]: 'WORD_EDITOR_QUICK_TABLE_MATRIX',
  [QuickTable.Double]: 'WORD_EDITOR_QUICK_TABLE_DOUBLE',
};

/** The Insert menu: Date and Time, Drop Cap, Signature Line, Chart, then the Quick Tables gallery. */
export function insertOptions(t: Translate): DropdownOption[] {
  return [
    {
      value: InsertAction.DateTime,
      label: t('WORD_EDITOR_INSERT_DATE_TIME'),
      icon: 'calendar',
      testId: 'insert-date-time',
    },
    {
      value: InsertAction.AutoCorrect,
      label: t('WORD_EDITOR_AUTOCORRECT_MENU'),
      icon: 'settings',
      testId: 'insert-autocorrect',
    },
    {
      value: InsertAction.LegacyForm,
      label: t('WORD_EDITOR_LEGACY_FORM_MENU'),
      icon: 'text',
      testId: 'insert-legacy-form',
    },
    {
      value: InsertAction.QrCode,
      label: t('WORD_EDITOR_QR_MENU'),
      icon: 'image',
      testId: 'insert-qr',
    },
    {
      value: InsertAction.Emoji,
      label: t('WORD_EDITOR_EMOJI_MENU'),
      icon: 'text',
      testId: 'insert-emoji',
    },
    {
      value: InsertAction.Gif,
      label: t('WORD_EDITOR_GIF_MENU'),
      icon: 'image',
      testId: 'insert-gif',
    },
    {
      value: InsertAction.TextFromFile,
      label: t('WORD_EDITOR_TEXT_FROM_FILE'),
      icon: 'upload',
      testId: 'insert-text-from-file',
    },
    {
      value: InsertAction.Equation,
      label: t('WORD_EDITOR_EQUATION_MENU'),
      icon: 'formula',
      testId: 'insert-equation',
    },
    {
      value: InsertAction.HorizontalLine,
      label: t('WORD_EDITOR_HORIZONTAL_LINE'),
      icon: 'lineSpacing',
      testId: 'insert-horizontal-line',
    },
    {
      value: InsertAction.ColumnBreak,
      label: t('WORD_EDITOR_COLUMN_BREAK'),
      icon: 'page',
      testId: 'insert-column-break',
    },
    {
      value: InsertAction.Field,
      label: t('WORD_EDITOR_FIELD_MENU'),
      icon: 'braces',
      testId: 'insert-field',
    },
    {
      value: InsertAction.DropCap,
      label: t('WORD_EDITOR_INSERT_DROP_CAP'),
      icon: 'text',
      testId: 'insert-drop-cap',
    },
    {
      value: InsertAction.SignatureLine,
      label: t('WORD_EDITOR_INSERT_SIGNATURE_LINE'),
      icon: 'signature',
      testId: 'insert-signature-line',
    },
    {
      value: InsertAction.Chart,
      label: t('WORD_EDITOR_INSERT_CHART'),
      icon: 'chart',
      testId: 'insert-chart',
    },
    {
      value: InsertAction.Fontwork,
      label: t('WORD_EDITOR_INSERT_FONTWORK'),
      icon: 'fontwork',
      testId: 'insert-fontwork',
    },
    ...Object.values(QuickTable).map(kind => ({
      value: QUICK_TABLE_PREFIX + kind,
      label: t('WORD_EDITOR_QUICK_TABLE', { name: t(QUICK_TABLE_LABELS[kind]) }),
      icon: 'table' as const,
      testId: 'quick-table-' + kind,
    })),
  ];
}

/** The Insert tab's galleries: cover page, header, footer, page number, text box, icons, diagram, screenshot, link and quick parts. */
export function insertGalleryOptions(t: Translate, signatures: boolean): DropdownOption[] {
  const item = (value: InsertAction, key: TranslationKey, icon: DropdownOption['icon'], testId: string): DropdownOption => ({
    value,
    label: t(key),
    icon,
    testId,
  });
  return [
    item(InsertAction.CoverPage, 'WORD_EDITOR_INSERT_COVER_PAGE_MENU', 'filePlus', 'insert-cover-page'),
    item(InsertAction.HeaderGallery, 'WORD_EDITOR_INSERT_HEADER_MENU', 'header', 'insert-header-gallery'),
    item(InsertAction.FooterGallery, 'WORD_EDITOR_INSERT_FOOTER_MENU', 'footer', 'insert-footer-gallery'),
    item(InsertAction.PageNumberGallery, 'WORD_EDITOR_INSERT_PAGE_NUMBER_MENU', 'page', 'insert-page-number-gallery'),
    item(InsertAction.LinkDialog, 'WORD_EDITOR_INSERT_LINK_MENU', 'link', 'insert-link-dialog'),
    item(InsertAction.TextBoxGallery, 'WORD_EDITOR_INSERT_TEXT_BOX_MENU', 'shape', 'insert-text-box-gallery'),
    item(InsertAction.Icons, 'WORD_EDITOR_INSERT_ICONS_MENU', 'sparkles', 'insert-icons'),
    item(InsertAction.Diagram, 'WORD_EDITOR_INSERT_DIAGRAM_MENU', 'layers', 'insert-diagram'),
    item(InsertAction.Screenshot, 'WORD_EDITOR_INSERT_SCREENSHOT_MENU', 'monitor', 'insert-screenshot'),
    ...(signatures ? [item(InsertAction.SignatureField, 'WORD_EDITOR_INSERT_SIGNATURE_FIELD_MENU', 'signature', 'insert-signature-field')] : []),
    item(InsertAction.QuickParts, 'WORD_EDITOR_INSERT_QUICK_PARTS_MENU', 'quickParts', 'insert-quick-parts'),
  ];
}

/** Insert > Import from PDF…, offered when the `importPdf` feature is on. */
export function importPdfOption(t: Translate): DropdownOption {
  return {
    value: InsertAction.ImportPdf,
    label: t('WORD_EDITOR_IMPORT_PDF'),
    icon: 'filePdf',
    testId: 'insert-import-pdf',
  };
}

/** Insert > Insert text from picture, and Import scanned PDF as text, offered when the `ocr` feature is on. */
export function ocrOptions(t: Translate): DropdownOption[] {
  return [
    { value: InsertAction.OcrPicture, label: t('WORD_EDITOR_OCR_INSERT_TEXT'), icon: 'image', testId: 'insert-ocr-picture' },
    { value: InsertAction.OcrImage, label: t('WORD_EDITOR_OCR_INSERT_IMAGE'), icon: 'image', testId: 'insert-ocr-image' },
    { value: InsertAction.OcrPdf, label: t('WORD_EDITOR_OCR_IMPORT_PDF'), icon: 'filePdf', testId: 'insert-ocr-pdf' },
  ];
}

export function wrapOptions(t: Translate): DropdownOption<WrapKind>[] {
  return options<WrapKind>(t, [
    [WrapKind.Inline, 'WORD_EDITOR_WRAP_INLINE'],
    [WrapKind.Square, 'WORD_EDITOR_SQUARE'],
    [WrapKind.TopBottom, 'WORD_EDITOR_WRAP_TOP_BOTTOM'],
    [WrapKind.Tight, 'WORD_EDITOR_WRAP_TIGHT'],
    [WrapKind.Through, 'WORD_EDITOR_WRAP_THROUGH'],
    [WrapKind.Front, 'WORD_EDITOR_WRAP_FRONT'],
    [WrapKind.Behind, 'WORD_EDITOR_WRAP_BEHIND'],
  ]);
}

/** Word's Arrange and Shape Format commands for the selection: Rotate, Group, the stacking order, then the shape's text and look. */
export function arrangeOptions(
  t: Translate,
  turnable: boolean,
  canGroup: boolean,
  isGroup: boolean,
  more: { floating?: boolean; isShape?: boolean; isChart?: boolean; isFontwork?: boolean; shapeText?: ShapeTextMode | null } = {}
): DropdownOption[] {
  const list: [ObjectAction, TranslationKey][] = turnable
    ? [
        [ObjectAction.RotateRight, 'WORD_EDITOR_ROTATE_RIGHT'],
        [ObjectAction.RotateLeft, 'WORD_EDITOR_ROTATE_LEFT'],
        [ObjectAction.FlipVertical, 'WORD_EDITOR_FLIP_VERTICAL'],
        [ObjectAction.FlipHorizontal, 'WORD_EDITOR_FLIP_HORIZONTAL'],
      ]
    : [];
  if (canGroup) list.push([ObjectAction.Group, 'WORD_EDITOR_GROUP']);
  if (isGroup) list.push([ObjectAction.Ungroup, 'WORD_EDITOR_UNGROUP']);
  if (more.floating) {
    list.push(
      [ObjectAction.BringForward, 'WORD_EDITOR_BRING_FORWARD'],
      [ObjectAction.SendBackward, 'WORD_EDITOR_SEND_BACKWARD'],
      [ObjectAction.BringToFront, 'WORD_EDITOR_BRING_TO_FRONT'],
      [ObjectAction.SendToBack, 'WORD_EDITOR_SEND_TO_BACK'],
      [ObjectAction.SelectionPane, 'WORD_EDITOR_SELECTION_PANE'],
      [ObjectAction.AnchorPage, 'WORD_EDITOR_ANCHOR_PAGE'],
      [ObjectAction.AnchorParagraph, 'WORD_EDITOR_ANCHOR_PARAGRAPH'],
      [ObjectAction.AnchorCharacter, 'WORD_EDITOR_ANCHOR_CHARACTER'],
      [ObjectAction.AlignLeft, 'WORD_EDITOR_ALIGN_LEFT'],
      [ObjectAction.AlignCenter, 'WORD_EDITOR_ALIGN_CENTER'],
      [ObjectAction.AlignRight, 'WORD_EDITOR_ALIGN_RIGHT'],
      [ObjectAction.AlignTop, 'WORD_EDITOR_ALIGN_TOP'],
      [ObjectAction.AlignMiddle, 'WORD_EDITOR_ALIGN_MIDDLE'],
      [ObjectAction.AlignBottom, 'WORD_EDITOR_ALIGN_BOTTOM'],
      [ObjectAction.DistributeH, 'WORD_EDITOR_DISTRIBUTE_H'],
      [ObjectAction.DistributeV, 'WORD_EDITOR_DISTRIBUTE_V']
    );
  }
  if (more.shapeText)
    list.push([
      ObjectAction.ShapeText,
      more.shapeText === ShapeTextMode.Edit
        ? 'WORD_EDITOR_SHAPE_EDIT_TEXT'
        : 'WORD_EDITOR_SHAPE_ADD_TEXT',
    ]);
  if (more.isChart)
    list.push(
      [ObjectAction.EditChart, 'WORD_EDITOR_CHART_EDIT_MENU'],
      [ObjectAction.AltText, 'WORD_EDITOR_ALT_TEXT_MENU']
    );
  if (more.isFontwork) list.push([ObjectAction.EditFontwork, 'WORD_EDITOR_FONTWORK_EDIT_MENU']);
  if (more.isShape)
    list.push(
      [ObjectAction.ShapeFormat, 'WORD_EDITOR_SHAPE_FORMAT_MENU'],
      [ObjectAction.FillPicture, 'WORD_EDITOR_SHAPE_FILL_PICTURE']
    );
  return options(t, list);
}

export function formControlOptions(t: Translate): DropdownOption[] {
  return options(t, [
    [FormControlAction.Checkbox, 'WORD_EDITOR_CONTROL_CHECKBOX'],
    [FormControlAction.List, 'WORD_EDITOR_CONTROL_LIST'],
    [FormControlAction.Date, 'WORD_EDITOR_CONTROL_DATE'],
    [FormControlAction.Text, 'WORD_EDITOR_CONTROL_TEXT'],
    [FormControlAction.RichText, 'WORD_EDITOR_CONTROL_RICH_TEXT'],
    [FormControlAction.Picture, 'WORD_EDITOR_CONTROL_PICTURE'],
    [FormControlAction.ChangePicture, 'WORD_EDITOR_CONTROL_CHANGE_PICTURE'],
    [FormControlAction.RepeatingSection, 'WORD_EDITOR_CONTROL_REPEATING'],
    [FormControlAction.Properties, 'WORD_EDITOR_CONTROL_PROPERTIES_MENU'],
  ]);
}

export function tocOptions(t: Translate): DropdownOption[] {
  return options(t, [
    [TocAction.Insert, 'WORD_EDITOR_TOC_INSERT'],
    [TocAction.Update, 'WORD_EDITOR_TOC_UPDATE'],
    [TocAction.Titled, 'WORD_EDITOR_TOC_TITLED'],
    [TocAction.Manual, 'WORD_EDITOR_TOC_MANUAL'],
    [TocAction.Custom, 'WORD_EDITOR_TOC_CUSTOM'],
    [TocAction.Remove, 'WORD_EDITOR_TOC_REMOVE'],
    [TocAction.Level1, 'WORD_EDITOR_TOC_ADD_LEVEL_1'],
    [TocAction.Level2, 'WORD_EDITOR_TOC_ADD_LEVEL_2'],
    [TocAction.Level3, 'WORD_EDITOR_TOC_ADD_LEVEL_3'],
    [TocAction.NoLevel, 'WORD_EDITOR_TOC_ADD_NONE'],
  ]);
}

export function pageOptions(t: Translate): DropdownOption[] {
  return withShortcuts(
    options(t, [
      [PageAction.Break, 'WORD_EDITOR_PAGE_BREAK_OPTION'],
      [PageAction.Blank, 'WORD_EDITOR_PAGE_BLANK_OPTION'],
      [PageAction.SectionNext, 'WORD_EDITOR_SECTION_NEXT_OPTION'],
      [PageAction.SectionContinuous, 'WORD_EDITOR_SECTION_CONTINUOUS_OPTION'],
      [PageAction.SectionEven, 'WORD_EDITOR_SECTION_EVEN_OPTION'],
      [PageAction.SectionOdd, 'WORD_EDITOR_SECTION_ODD_OPTION'],
      [PageAction.Watermark, 'WORD_EDITOR_WATERMARK_OPTION'],
      [PageAction.Duplicate, 'WORD_EDITOR_PAGE_DUPLICATE_OPTION'],
      [PageAction.Delete, 'WORD_EDITOR_PAGE_DELETE_OPTION'],
      [PageAction.Setup, 'WORD_EDITOR_PAGE_SETUP_OPTION'],
    ]),
    { [PageAction.Break]: 'Ctrl+Enter' }
  );
}
