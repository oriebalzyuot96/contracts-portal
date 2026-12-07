export enum StoryKind {
  Main = 'main',
  Header = 'header',
  Footnote = 'footnote',
  Endnote = 'endnote',
  Comment = 'comment',
  TextBox = 'textBox',
}

/** How a field of the .doc is written: as a field, as a w:hyperlink, or left out inside another's code. */
export enum FieldMode {
  Complex = 'complex',
  Link = 'link',
  Skip = 'skip',
}

/** Whether a field is still in its code (before 0x14) or in its result. */
export enum FieldPhase {
  Instr = 'instr',
  Result = 'result',
}
