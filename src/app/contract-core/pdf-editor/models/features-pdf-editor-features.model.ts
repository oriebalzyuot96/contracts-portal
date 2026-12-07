/**
 * The editing tools of the PDF editor that each environment can switch off. Every tool only shows
 * while fields are being placed; viewing, signing and review never show them.
 */
export interface PdfEditorFeatures {
  /** Right-click, long-press and ContextMenu-key menu on fields and empty spots. */
  contextMenu: boolean;
  /** Dragging a field onto another page, and the menu's move to previous / next page. */
  crossPageDrag: boolean;
  /** Copy, paste and duplicate (menu and Ctrl+C / Ctrl+V / Ctrl+D). */
  copyPaste: boolean;
  /** The rulers toggle in the toolbar. */
  rulers: boolean;
  /** The grid toggle in the toolbar. */
  grid: boolean;
  /** The field properties panel; off, the gear and the menu open the host's settings dialog. */
  propertiesPanel: boolean;
  /** Shift / Ctrl+click, box drag and Ctrl+A to select several fields. */
  multiSelect: boolean;
  /** Align buttons in the selection bar. */
  align: boolean;
  /** Distribute buttons in the selection bar. */
  distribute: boolean;
  /** Lock / unlock in the selection bar. */
  lock: boolean;
  /** Copy format in the selection bar. */
  formatPainter: boolean;
  /** Detect fields from the document text (also needs the host's onDetectedFieldsAccept). */
  detectFields: boolean;
  /** "Add field here" on an empty spot's menu (also needs the host's onDetectedFieldsAccept). */
  addFromMenu: boolean;
  /** "Add fields by phrase" on an empty spot's menu (also needs the host's onDetectedFieldsAccept). */
  anchorPlacement: boolean;
  /** Draw field: drag a box on the page, then pick its type (also needs addFromMenu). */
  drawField: boolean;
  /** Delete a field, or the selected fields, from the menus and the keyboard. */
  deleteFields: boolean;
  /** "Size and position" in a field's menu. */
  sizePosition: boolean;
  /** The screen's yes/no settings of a field (Required...) in its menu. */
  fieldMenuToggles: boolean;
  /** Double-tap to zoom on touch screens. */
  doubleTapZoom: boolean;
  /** Undo and redo of moves and resizes (toolbar and Ctrl+Z / Ctrl+Y). */
  undoRedo: boolean;
  /** Moving a field to another recipient from its menu (also needs the host's onMoveToRecipient). */
  moveToRecipient: boolean;
  /** The list of every field, grouped by recipient and page. */
  fieldsList: boolean;
  /** Numbered Tab order of the fields: badges on the pages, reorder in the fields list, Alt+Up / Alt+Down. */
  tabOrder: boolean;
  /** The chip naming the recipient of a field, on hover and while selected. */
  recipientChip: boolean;
  /** The keyboard shortcuts panel, from the menu or "?". */
  shortcuts: boolean;
  /** Turning, moving and deleting pages and adding a signatures page (also needs the screen's page edits). */
  pageTools: boolean;
  /** The full-area grid of every page: choose, turn, copy, delete, extract and drag pages into a new order (also needs the screen's page edits). */
  pageGrid: boolean;
  /** Editing the PDF's own text (also needs the screen's page edits). */
  editText: boolean;
  /** The document check of the PDF's text, with its fixes. */
  textCheck: boolean;
  /** Find and replace in the PDF's text. */
  findReplace: boolean;
  /** Dictating into a text box with the microphone. */
  dictation: boolean;
  /** Adding a blank page to write on. */
  blankPage: boolean;
  /** Word suggestions while typing in a text box, Arabic and English. */
  autocomplete: boolean;
  /** The + between pages: insert a blank page, a signatures page or another PDF's pages there. */
  insertPages: boolean;
  /** Pictures, shapes and tables in text editing. */
  insertImages: boolean;
  insertShapes: boolean;
  insertTables: boolean;
  /** Bar, line, pie and donut charts drawn from a table of numbers (Word’s Insert > Chart). */
  insertCharts: boolean;
  /** A watermark on every page (Word’s Design > Watermark). */
  watermark: boolean;
  /** Page numbers on every page (Word’s Insert > Page Number). */
  pageNumbers: boolean;
  /** A copy of the current page, right after it. */
  duplicatePage: boolean;
  /** The symbols menu while editing text (§ © ™ ✓ ﷼ …). */
  symbols: boolean;
  /** Today’s date typed into a text box. */
  insertDate: boolean;
  /** Word count of the document: pages, words, characters, lines. */
  wordCount: boolean;
  /** Opening the PDF's text in the Word editor, then going on with it as Word or as a new PDF. */
  editInWord: boolean;
  /** Pen, highlighter and sticky notes while editing text. */
  annotations: boolean;
  /** Ready-made stamps (approved, received, true copy and more) with the date. */
  stamps: boolean;
  /** Web and mail links on the page. */
  links: boolean;
  /** Blacking out text and removing it from the file (the page is rewritten as a picture). */
  redaction: boolean;
  /**
   * Edited lines of the page lose their old text from the file (not just covered), and the new text
   * is written as real text: selectable, searchable and read by screen readers.
   */
  realTextReplace: boolean;
  /** Shapes are saved as vector paths; off keeps them as pictures. */
  vectorShapes: boolean;
  /** Superscript, subscript and small capitals. */
  charFormats: boolean;
  /** The format painter for text boxes. */
  textPainter: boolean;
  /** Space after each paragraph. */
  paragraphSpacing: boolean;
  /** Turning, mirroring and cropping pictures. */
  imageTools: boolean;
  /** A header and footer on every page. */
  headerFooter: boolean;
  /** Rewriting a page as a picture, so hidden or covered text is gone. */
  flattenPage: boolean;
  /** Saving chosen pages as a new PDF. */
  extractPages: boolean;
  /** Finding blank pages and removing the ones chosen. */
  removeBlankPages: boolean;
  /** Cropping page margins. */
  cropPages: boolean;
  /** Putting pages on another page size. */
  resizePages: boolean;
  /** Making a PDF from pictures, or adding them as pages. */
  imagesToPdf: boolean;
  /** Saving pages as PNG or JPG pictures. */
  pdfToImages: boolean;
  /** Saving the pictures inside the PDF. */
  extractImages: boolean;
  /** Splitting the PDF by page ranges. */
  splitByRanges: boolean;
  /** Saving the PDF smaller. */
  optimizePdf: boolean;
  /** Comparing the PDF with another PDF, page by page. */
  compareDocuments: boolean;
  /** Going back to the PDF as it was before a page change. */
  versionHistory: boolean;
  /** The document’s own bookmarks, to jump to a section. */
  bookmarks: boolean;
  /** Ctrl+G jumps to the page number box. */
  goToPage: boolean;
  /** Round resize handles on every side of a field, as an option beside the corner grip. */
  resizeHandles: boolean;
  /** The choice of background behind the pages (white, tint, patterns). */
  canvasBackground: boolean;
  /** The choice of field corner roundness. */
  fieldRadius: boolean;
  /**
   * The Appearance section of a field's settings: its own corner, edge style and colour, and
   * opacity. The backend does not store these yet, so they last until the page is reloaded.
   */
  fieldAppearance: boolean;
  /** A dialog to read and edit the document's properties, and to remove identifying data. */
  documentProperties: boolean;
  /** Bates numbering, page labels and the table of contents editor. */
  batesNumbering: boolean;
  /** Reading scanned pages into searchable text (OCR); off until it has been tested. */
  ocr: boolean;
  /** Measuring distances and areas on the pages. Reads only, so viewing keeps it. */
  measureTool: boolean;
  /** Picking a picture that is part of the page (logo, stamp) to replace, crop, move, resize or delete it. */
  editPageImages: boolean;
  /** Changing the address, page or area of the file's links, or deleting them. */
  editLinks: boolean;
  /** The bookmarks editor: rename, change page, reorder, nest, delete and add. */
  editBookmarks: boolean;
  /** A PDF report of a comparison of two versions, from the compare tab. */
  compareReport: boolean;
  /** The accessibility check button among the PDF library tools. Hidden for now at the business's request. */
  accessibilityCheck: boolean;
  /**
   * Offering to turn a PDF's own form fields into the editor's fields when it is opened (also
   * needs the host's onDetectedFieldsAccept, which adds them).
   */
  importFormFields: boolean;
  /** Adding several PDFs to the document in one step (page tools menu). */
  mergePdfs: boolean;
  /**
   * Presentation mode on a dark stage with its own controls: page turning by arrows, keys and
   * swipes, fit to page or width, and a screen kept awake. Off, presentation mode keeps its plain
   * full screen with an exit button. A reading tool, so every screen keeps it.
   */
  presentationStage: boolean;
  /**
   * The Presentation mode button and menu row. Off, a screen that provides PDF_FULLSCREEN_HANDLER
   * gets a Full screen switch in its place.
   */
  presentationMode: boolean;
  /** A picture cut into one strip per page edge (a seal across the pages), in the watermark panel. */
  crossPageSeal: boolean;
  /** A round handle above a selected stamp or image field turns it, and the Rotation box in its panel. */
  fieldRotation: boolean;
  /** Reads the page aloud with the browser's own voice, highlighting each word as it is spoken. */
  readAloud: boolean;
  /** Shows the contract's text as a plain page that wraps when enlarged, with the reader's font and spacing. */
  readerView: boolean;
  /** Names each page for screen readers ("page 3 of 67") and marks its text with its language. */
  screenReaderText: boolean;
  /** Approval: the signer may move and resize the fields the sender marked movable or resizable. */
  approvalMoveResize: boolean;
  /**
   * Upload: the sender's "signer can move" and "signer can resize" options on a field. Optional, and
   * off when an environment does not set it.
   */
  uploadMoveResize?: boolean;
  /** The search box and its menu entry. */
  search: boolean;
  /** Download the PDF, from the toolbar and its menu. */
  download: boolean;
  /** Print, from the toolbar and its menu. */
  print: boolean;
  /** Download the document as a Word file, while placing fields. */
  downloadWord: boolean;
  /** Zoom in and out, fit page and fit width. */
  zoom: boolean;
  /** The page thumbnails panel switch. */
  thumbnails: boolean;
  /** Turning the pages on screen, left and right. */
  viewRotate: boolean;
  /** Previous, next, first and last page buttons. */
  pageNavigation: boolean;
  /** Previous and next field buttons. */
  fieldNavigation: boolean;
  /** Highlight my fields and empty fields. */
  highlightFields: boolean;
  /** "Highlight all fields" in the toolbar menu (also needs highlightFields). */
  highlightAllFields: boolean;
  /** "Highlight empty required fields" in the toolbar menu (also needs highlightFields). */
  highlightEmptyFields: boolean;
}
