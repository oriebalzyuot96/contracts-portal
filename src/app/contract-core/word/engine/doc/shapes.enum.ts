/** OfficeArt record types ([MS-ODRAW] 2.2) the drawing reader looks at. */
export enum EscherRecord {
  DggContainer = 0xf000,
  BStoreContainer = 0xf001,
  DgContainer = 0xf002,
  SpgrContainer = 0xf003,
  SpContainer = 0xf004,
  Fbse = 0xf007,
  Fsp = 0xf00a,
  Opt = 0xf00b,
  ClientTextbox = 0xf00d,
  TertiaryOpt = 0xf122,
}

/** OfficeArt shape properties ([MS-ODRAW] 2.3) used for text boxes and floating pictures. */
export enum EscherProp {
  LTxid = 0x0080,
  DxTextLeft = 0x0081,
  DyTextTop = 0x0082,
  DxTextRight = 0x0083,
  DyTextBottom = 0x0084,
  AnchorText = 0x0087,
  Pib = 0x0104,
  FillColor = 0x0181,
  FillBooleans = 0x01bf,
  LineColor = 0x01c0,
  LineWidth = 0x01cb,
  LineBooleans = 0x01ff,
}

/** FSP flags ([MS-ODRAW] 2.2.40). */
export enum FspFlag {
  Group = 0x0001,
  Child = 0x0002,
  Patriarch = 0x0004,
  Deleted = 0x0008,
}

/** msosptTextBox: the shape type of a plain text box. */
export const SHAPE_TEXT_BOX = 202;
/** msosptPictureFrame. */
export const SHAPE_PICTURE_FRAME = 75;

/** Pictures whose bytes are read once the story XML is written. */
export enum PendingPictureKind {
  /** An inline picture (PICF in the Data stream). */
  Inline = 'inline',
  /** A floating picture: a shape whose pib names an entry of the blip store. */
  Floating = 'floating',
}
