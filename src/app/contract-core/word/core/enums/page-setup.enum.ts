/** Paper sizes offered by the page setup dialog. */
export enum PaperSize {
  A3 = 'a3',
  A4 = 'a4',
  A5 = 'a5',
  B4 = 'b4',
  B5 = 'b5',
  Letter = 'letter',
  Legal = 'legal',
  Tabloid = 'tabloid',
  Executive = 'executive',
  Custom = 'custom',
}

/** Margin presets, as Word names them. */
export enum MarginPreset {
  Normal = 'normal',
  Narrow = 'narrow',
  Wide = 'wide',
  Moderate = 'moderate',
  Mirrored = 'mirrored',
  Custom = 'custom',
}

export enum PageOrientation {
  Portrait = 'portrait',
  Landscape = 'landscape',
}

/** Which sections a page setup change applies to. */
export enum PageSetupScope {
  Section = 'section',
  Document = 'document',
  /** From the caret on: a section break is inserted at the caret and the setup applies to it and what follows. */
  FromHere = 'here',
  /** Only the selected text: section breaks are inserted around it. */
  Selection = 'selection',
}
