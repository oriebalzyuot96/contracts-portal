/** Content of a Word 97-2003 file that the conversion could not carry over exactly. */
export enum DocImportWarning {
  /** A text box with no shape to place it: its text follows the story it belongs to. */
  TextBoxUnplaced = 'textBoxUnplaced',
  /** A text box whose size or position could not be read: it is placed at a default size. */
  TextBoxGeometry = 'textBoxGeometry',
  /** A drawing shape (line, autoshape, group or WordArt) that is not a text box or a picture. */
  ShapeNotConverted = 'shapeNotConverted',
  /** A picture in a format the editor cannot draw (such as Mac PICT): a grey box keeps its place. */
  PictureNotConverted = 'pictureNotConverted',
  /** An embedded object (OLE): its picture is kept, the object itself is not. */
  EmbeddedObject = 'embeddedObject',
  /** Macros (VBA) are not carried into the .docx. */
  MacrosDropped = 'macrosDropped',
  /**
   * A .docx whose [Content_Types].xml was missing, malformed or unsafe: it was rebuilt from the
   * parts in the package, so later saves do not fail on it.
   */
  ContentTypesRebuilt = 'contentTypesRebuilt',
}
