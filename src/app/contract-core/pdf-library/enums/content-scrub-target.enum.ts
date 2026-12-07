/** Places outside the page content where redaction removes the redacted text. */
export enum ScrubTarget {
  Info = 'info',
  Xmp = 'xmp',
  MarkedContent = 'marked-content',
  StructureElement = 'structure-element',
  ParentTreeEntry = 'parent-tree-entry',
  Outline = 'outline',
  PageLabel = 'page-label',
  FormField = 'form-field',
  AnnotationContents = 'annotation-contents',
  EmbeddedFile = 'embedded-file',
}
