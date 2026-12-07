/** Paragraph list kinds; values match the engine. */
export enum ListKind {
  Bullet = 'bullet',
  Number = 'number',
}

/** Header and footer parts; values match the engine. */
export enum PagePart {
  Header = 'header',
  Footer = 'footer',
}

/** Footnotes and endnotes; values match the engine. */
export enum NoteKind {
  Footnote = 'footnote',
  Endnote = 'endnote',
}

/** Page decorations drawn by the view. */
export enum PageDecor {
  Grid = 'grid',
  Rulers = 'rulers',
  Marks = 'marks',
  TableResize = 'tableResize',
}

export enum TableAction {
  Insert2 = 'insert2',
  Insert3 = 'insert3',
  Insert4 = 'insert4',
  InsertGrid = 'insertGrid',
  InsertCustom = 'insertCustom',
  Properties = 'properties',
  RowAbove = 'rowAbove',
  RowBelow = 'rowBelow',
  ColBefore = 'colBefore',
  ColAfter = 'colAfter',
  Merge = 'merge',
  Unmerge = 'unmerge',
  Split = 'split',
  Direction = 'direction',
  Header = 'header',
  ShadeGreen = 'shade:DCEFEB',
  ShadeGrey = 'shade:E7E9EC',
  ShadeNone = 'shade:',
  Borders = 'borders',
  NoBorders = 'noBorders',
  RowDelete = 'rowDelete',
  ColDelete = 'colDelete',
  TableDelete = 'tableDelete',
  TextToTable = 'textToTable',
  TableToText = 'tableToText',
  Caption = 'caption',
  Formula = 'formula',
  Sort = 'sort',
  SelectRow = 'selectRow',
  SelectColumn = 'selectColumn',
  SelectTable = 'selectTable',
  DistributeColumns = 'distributeColumns',
  DistributeRows = 'distributeRows',
  AutoFit = 'autoFit',
  AlignStart = 'alignStart',
  AlignCenter = 'alignCenter',
  AlignEnd = 'alignEnd',
  IndentMore = 'indentMore',
  IndentLess = 'indentLess',
  HeaderRows = 'headerRows',
  RowBreakAllow = 'rowBreakAllow',
  RowBreakKeep = 'rowBreakKeep',
  SplitTable = 'splitTable',
  MergeNext = 'mergeNext',
  Size = 'size',
  TextAcross = 'textAcross',
  TextDown = 'textDown',
  TextUp = 'textUp',
  CellLook = 'cellLook',
  Style = 'tableStyle',
}

/** Table actions Word can record as tracked changes. */
export const TRACKABLE_TABLE_ACTIONS: readonly TableAction[] = [TableAction.RowAbove, TableAction.RowBelow, TableAction.RowDelete];

export enum PageAction {
  Break = 'break',
  Blank = 'blank',
  SectionNext = 'section-next',
  SectionContinuous = 'section-continuous',
  SectionEven = 'section-even',
  SectionOdd = 'section-odd',
  Watermark = 'watermark',
  Duplicate = 'duplicate',
  Delete = 'delete',
  Setup = 'setup',
}

export enum TocAction {
  Insert = 'insert',
  Update = 'update',
  Titled = 'titled',
  Manual = 'manual',
  Custom = 'custom',
  Remove = 'remove',
  Level1 = 'level1',
  Level2 = 'level2',
  Level3 = 'level3',
  NoLevel = 'noLevel',
}

/** Word's Add Text choices in outline-level order; Do Not Show is not one of them. */
export const TOC_LEVEL_ACTIONS: readonly string[] = [
  TocAction.Level1,
  TocAction.Level2,
  TocAction.Level3,
];

export enum ShapeKind {
  TextBox = 'textbox',
  Rect = 'rect',
  RoundRect = 'roundRect',
  Ellipse = 'ellipse',
  Diamond = 'diamond',
  Triangle = 'triangle',
  RightArrow = 'rightArrow',
  Line = 'line',
  Pentagon = 'pentagon',
  Hexagon = 'hexagon',
  Octagon = 'octagon',
  Parallelogram = 'parallelogram',
  Trapezoid = 'trapezoid',
  RightTriangle = 'rtTriangle',
  Plus = 'plus',
  Star4 = 'star4',
  Star5 = 'star5',
  Star6 = 'star6',
  LeftArrow = 'leftArrow',
  UpArrow = 'upArrow',
  DownArrow = 'downArrow',
  Chevron = 'chevron',
  Callout = 'wedgeRectCallout',
  FlowProcess = 'flowChartProcess',
  FlowDecision = 'flowChartDecision',
  FlowData = 'flowChartData',
  LineArrow = 'straightConnector1',
  Freeform = 'freeform',
}

/** Rotate, flip and group commands on the selected drawing objects. */
export enum ObjectAction {
  RotateRight = 'rotateRight',
  RotateLeft = 'rotateLeft',
  FlipVertical = 'flipVertical',
  FlipHorizontal = 'flipHorizontal',
  Group = 'group',
  Ungroup = 'ungroup',
  Delete = 'delete',
  Picture = 'picture',
  SavePicture = 'savePicture',
  OcrPicture = 'ocrPicture',
  OriginalSize = 'originalSize',
  ShapeText = 'shapeText',
  ShapeFormat = 'shapeFormat',
  FillPicture = 'fillPicture',
  BringForward = 'bringForward',
  SendBackward = 'sendBackward',
  BringToFront = 'bringToFront',
  SendToBack = 'sendToBack',
  SelectionPane = 'selectionPane',
  Caption = 'caption',
  EditChart = 'editChart',
  AltText = 'altText',
  EditFontwork = 'editFontwork',
  AlignLeft = 'align:left',
  AlignCenter = 'align:center',
  AlignRight = 'align:right',
  AlignTop = 'align:top',
  AlignMiddle = 'align:middle',
  AlignBottom = 'align:bottom',
  DistributeH = 'align:distributeH',
  DistributeV = 'align:distributeV',
  AnchorPage = 'anchor:page',
  AnchorParagraph = 'anchor:paragraph',
  AnchorCharacter = 'anchor:character',
}

export enum VersionAction {
  Open = 'open',
  Download = 'download',
  Restore = 'restore',
  Compare = 'compare',
  Delete = 'delete',
}

/** Paragraph alignment in reading order; the engine stores left and right. */
export enum ParagraphAlign {
  Start = 'start',
  Center = 'center',
  End = 'end',
  Both = 'both',
}

/** Stepping through changes, comments or fields. */
export enum StepDirection {
  Back = -1,
  Forward = 1,
}

/** Value of the Symbol menu item that inserts today's date rather than a character. */
export const TODAY = 'today';

/** Value of the Symbol menu item that opens the Special character dialog. */
export const MORE_SYMBOLS = 'moreSymbols';

/** The Insert menu: dialogs, and the Quick Tables gallery as `quick:` followed by the table. */
export enum InsertAction {
  DateTime = 'dateTime',
  HorizontalLine = 'horizontalLine',
  ColumnBreak = 'columnBreak',
  Equation = 'equation',
  AutoCorrect = 'autoCorrect',
  SpecialChars = 'specialChars',
  Field = 'field',
  DropCap = 'dropCap',
  SignatureLine = 'signatureLine',
  ImportPdf = 'importPdf',
  OcrPicture = 'ocrPicture',
  OcrPdf = 'ocrPdf',
  OcrImage = 'ocrImage',
  Chart = 'chart',
  Fontwork = 'fontwork',
  TextFromFile = 'textFromFile',
  QrCode = 'qrCode',
  LegacyForm = 'legacyForm',
  Emoji = 'emoji',
  Gif = 'gif',
  CoverPage = 'coverPage',
  HeaderGallery = 'headerGallery',
  FooterGallery = 'footerGallery',
  PageNumberGallery = 'pageNumberGallery',
  TextBoxGallery = 'textBoxGallery',
  Icons = 'icons',
  Diagram = 'diagram',
  Screenshot = 'screenshot',
  LinkDialog = 'linkDialog',
  SignatureField = 'signatureField',
  QuickParts = 'quickParts',
}

export const QUICK_TABLE_PREFIX = 'quick:';

/** Insert menu values that put one formatting mark in: `mark:` followed by its hex code point. */
export const MARK_PREFIX = 'mark:';

/** The small dialogs of the Insert menu and the table conversions. */
export enum InsertDialog {
  DateTime = 'dateTime',
  TableSize = 'tableSize',
  Equation = 'equation',
  Redact = 'redact',
  Thesaurus = 'thesaurus',
  Language = 'language',
  Tabs = 'tabs',
  AutoCorrect = 'autoCorrect',
  SortTable = 'sortTable',
  SpecialChars = 'specialChars',
  Field = 'field',
  DropCap = 'dropCap',
  SignatureLine = 'signatureLine',
  TextToTable = 'textToTable',
  TableToText = 'tableToText',
  Caption = 'caption',
  Freeform = 'freeform',
  Emoji = 'emoji',
  Gif = 'gif',
  PasteSpecial = 'pasteSpecial',
  NoteSettings = 'noteSettings',
  Theme = 'theme',
  About = 'about',
  Qr = 'qr',
  StyleInspector = 'styleInspector',
  StyleLoad = 'styleLoad',
  CellLook = 'cellLook',
  TableStyle = 'tableStyle',
  LegacyForm = 'legacyForm',
  InsertGallery = 'insertGallery',
  TableGrid = 'tableGrid',
  Link = 'link',
  StyleSets = 'styleSets',
  ParagraphSpacing = 'paragraphSpacing',
  PageFill = 'pageFill',
  PageBorders = 'pageBorders',
  ImproveDocument = 'improveDocument',
}

/** The References menu. */
export enum ReferenceAction {
  Bookmark = 'bookmark',
  CrossRef = 'crossref',
  Update = 'update',
  Caption = 'caption',
  Figures = 'figures',
  MarkEntry = 'markEntry',
  Index = 'index',
  UpdateIndex = 'updateIndex',
  Sources = 'sources',
  Citation = 'citation',
  Bibliography = 'bibliography',
  Placeholder = 'placeholder',
  MarkCitation = 'markCitation',
  Authorities = 'authorities',
  UpdateAuthorities = 'updateAuthorities',
  NoteSettings = 'noteSettings',
  NextFootnote = 'nextFootnote',
  PreviousFootnote = 'previousFootnote',
  NextEndnote = 'nextEndnote',
  ShowNotes = 'showNotes',
}

/** The dialogs of the References menu. */
export enum ReferencesDialog {
  Caption = 'caption',
  Figures = 'figures',
  MarkEntry = 'markEntry',
  Index = 'index',
  Sources = 'sources',
  Citation = 'citation',
  Toc = 'toc',
  MarkCitation = 'markCitation',
  Authorities = 'authorities',
}

/** The Contract tools menu. */
export enum ContractAction {
  WordsAr = 'wordsAr',
  WordsEn = 'wordsEn',
  WordsArLinked = 'wordsArLinked',
  WordsEnLinked = 'wordsEnLinked',
  UpdateAmounts = 'updateAmounts',
  Check = 'check',
  Condition = 'condition',
  RemoveCondition = 'removeCondition',
  PreviewRules = 'previewRules',
  GenerateRules = 'generateRules',
  FillPreview = 'fillPreview',
  MailMerge = 'mailMerge',
  SaveTypes = 'saveTypes',
  Bilingual = 'bilingual',
  BilingualMode = 'bilingualMode',
  Completion = 'completion',
  Suggestions = 'suggestions',
}
