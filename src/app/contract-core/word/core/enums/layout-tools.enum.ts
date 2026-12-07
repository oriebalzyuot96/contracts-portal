/** Layout > Columns: the presets of Word's gallery, then its switches. */
export enum ColumnsChoice {
  One = '1',
  Two = '2',
  Three = '3',
  Left = 'left',
  Right = 'right',
  Line = 'line',
  More = 'more',
}

/** Layout > Breaks. */
export enum BreakChoice {
  Page = 'page',
  Column = 'column',
  TextWrapping = 'wrap',
  SectionNext = 'nextPage',
  SectionContinuous = 'continuous',
  SectionEven = 'evenPage',
  SectionOdd = 'oddPage',
}

/** Layout > Line Numbers. */
export enum LineNumbersChoice {
  None = 'none',
  Continuous = 'continuous',
  Page = 'newPage',
  Section = 'newSection',
  Suppress = 'suppress',
  Options = 'options',
}

/** The four boxes of Layout > Paragraph: indents and spacing of the paragraphs at the caret. */
export enum ParagraphBox {
  Start = 'start',
  End = 'end',
  Before = 'before',
  After = 'after',
}

/** Layout > Position: where on the page a floating object sits, text wrapping around it. */
export enum PagePosition {
  TopLeft = 'top-left',
  TopCenter = 'top-center',
  TopRight = 'top-right',
  MiddleLeft = 'middle-left',
  MiddleCenter = 'middle-center',
  MiddleRight = 'middle-right',
  BottomLeft = 'bottom-left',
  BottomCenter = 'bottom-center',
  BottomRight = 'bottom-right',
}
