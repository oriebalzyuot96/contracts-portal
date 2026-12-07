/** Checks of the accessibility checker, a documented subset of what PDF/UA-1 asks for. */
export enum AccessibilityRule {
  /** The catalog has no /MarkInfo << /Marked true >>. */
  NotMarked = 'not-marked',
  /** The catalog has no /StructTreeRoot. */
  NoStructureTree = 'no-structure-tree',
  /** The catalog has no /Lang. */
  NoLanguage = 'no-language',
  /** The document information has no /Title. */
  NoTitle = 'no-title',
  /** Viewers are not told to show the title (/ViewerPreferences /DisplayDocTitle true). */
  TitleNotDisplayed = 'title-not-displayed',
  /** A page with content has no marked content tied to the structure tree. */
  UntaggedPage = 'untagged-page',
  /** A Figure element has neither /Alt nor /ActualText. */
  FigureWithoutAlt = 'figure-without-alt',
  /** A Table element has no TH cell. */
  TableWithoutHeaders = 'table-without-headers',
  /** A heading level is skipped (H1 followed by H3). */
  HeadingLevelSkipped = 'heading-level-skipped',
  /** A form field has no /TU (accessible name). */
  FieldWithoutName = 'field-without-name',
  /** A page with annotations does not set /Tabs /S (tab order by structure). */
  TabOrderNotStructure = 'tab-order-not-structure',
}

/** How much a finding stops assistive technology from using the document. */
export enum FindingSeverity {
  Error = 'error',
  Warning = 'warning',
}
