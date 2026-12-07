/** Why content was marked as an artifact instead of being tagged. */
export enum ArtifactReason {
  /** Text repeated at the same place on several pages (running header or footer). */
  HeaderFooter = 'header-footer',
  /** A page number in the top or bottom margin. */
  PageNumber = 'page-number',
  /** Lines, rules, boxes, shadings and tiny images. */
  Decoration = 'decoration',
  /** An image covering the page under its text. */
  Background = 'background',
  /** The same image at the same place on several pages (a letterhead logo). */
  RepeatedImage = 'repeated-image',
  /** A form XObject with neither text nor images. */
  FormXObject = 'form-xobject',
}

/** Things the tagger did that a person should know about. */
export enum AutoTagWarning {
  /** One text operator showed text of several elements; it was given to the one with most of it. */
  SharedOperator = 'shared-operator',
  /** A form XObject holds text of several elements; all of it was tagged with the first. */
  FormTextMerged = 'form-text-merged',
  /** A link annotation covers no text; it was tagged on its own. */
  LinkWithoutText = 'link-without-text',
  /** A table's first row is not bold and was taken as its header row. */
  HeaderRowAssumed = 'header-row-assumed',
  /** A figure's alternative text was taken from a caption next to it. */
  AltFromCaption = 'alt-from-caption',
  /** Marked content with MCIDs left from an earlier structure tree was removed. */
  OldMarkedContentRemoved = 'old-marked-content-removed',
  /** A form XObject has MCIDs of its own that the new structure tree does not reference. */
  FormMarkedContentKept = 'form-marked-content-kept',
}

/** Why a file could not be tagged; the document is left unchanged. */
export enum AutoTagErrorReason {
  /** The file already has a structure tree; pass `replace: true` to rebuild it. */
  AlreadyTagged = 'already-tagged',
  /** A page has more operators than the content reader takes. */
  ContentTooLarge = 'content-too-large',
  /** Anything else that went wrong while planning or applying the tags. */
  Failed = 'failed',
}

/** Where a figure's alternative text came from. */
export enum AltSource {
  None = 'none',
  /** Copied from a caption ("Figure 2: ...", "شكل ٢"); a guess the user should confirm. */
  Caption = 'caption',
}

/** Where a form field's accessible name (/TU) came from. */
export enum FieldNameSource {
  /** The field already had one. */
  Existing = 'existing',
  /** The text next to or above the widget. */
  Label = 'label',
  /** The field's own name (/T), when no label was found. */
  Name = 'name',
}

/** What a person still has to supply for the file to be fully accessible. */
export enum PendingInput {
  /** A figure has no alternative text. */
  FigureAlt = 'figure-alt',
  /** A figure's alternative text was guessed from a caption. */
  FigureAltReview = 'figure-alt-review',
  /** The document has no title and none could be found. */
  Title = 'title',
  /** A page shows no text (a scan); it needs OCR before it can be read. */
  Ocr = 'ocr',
}

/** How a form XObject drawn on a page was handled. */
export enum FormXObjectHandling {
  /** Tagged as part of the text element it shows. */
  Tagged = 'tagged',
  /** Tagged as a figure (images and no text). */
  Figure = 'figure',
  /** Marked as an artifact. */
  Artifact = 'artifact',
}

/** Where the document title came from. */
export enum TitleSource {
  Existing = 'existing',
  Option = 'option',
  Heading = 'heading',
  None = 'none',
}
