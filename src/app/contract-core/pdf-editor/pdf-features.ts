import { inject, type Provider } from '@angular/core';
import type { PdfEditorFeatures } from './models/features-pdf-editor-features.model';
import { ALL_PDF_EDITOR_FEATURES, PDF_EDITOR_FEATURES } from './constants/features.constants';

/** Reading tools every screen keeps; only the environment switch hides them. */
const VIEW_TOOLS: readonly (keyof PdfEditorFeatures)[] = [
  'search',
  'download',
  'print',
  'zoom',
  'thumbnails',
  'viewRotate',
  'pageNavigation',
  'fieldNavigation',
  'highlightFields',
  'highlightAllFields',
  'highlightEmptyFields',
];

const NONE: PdfEditorFeatures = Object.fromEntries(
  Object.keys(ALL_PDF_EDITOR_FEATURES).map(key => [
    key,
    VIEW_TOOLS.includes(key as keyof PdfEditorFeatures),
  ])
) as unknown as PdfEditorFeatures;

/**
 * What each business screen offers. A screen passes its preset to dc-pdf-viewer (editorFeatures);
 * every tool is on in every environment. Editing tools only ever show while
 * fields are being placed, so viewers and signing keep just what helps reading.
 */
export const PDF_EDITOR_SCREENS = {
  /**
   * Company template and contract upload: fields are placed per recipient and the screen's forms
   * own them. Duplicating and detected fields run through the screen (its one-signature rule);
   * page moves and copied text styles are written back into its form (onFieldsChanged). The
   * editor's own properties panel stays off: the screen's panel is the one that is saved. Lock
   * stays in the editor, so a placed field is not moved by accident.
   */
  placingFields: { ...ALL_PDF_EDITOR_FEATURES, propertiesPanel: false },
  /**
   * Upload document template: placing fields with the screen's own panel. A field picked there is
   * drawn on the page, with the pages it repeats on chosen in the draw bar.
   */
  uploadTemplate: { ...ALL_PDF_EDITOR_FEATURES, propertiesPanel: false },
  /** Template details, review before sending, file preview: reading only. */
  viewer: {
    ...NONE,
    doubleTapZoom: true,
    measureTool: true,
    presentationStage: true,
    presentationMode: true,
    readAloud: true,
    readerView: true,
    screenReaderText: true,
  },
  /**
   * Signing: reading, double-tap zoom on phones and undo/redo of the values filled in. The signing
   * page offers its own full screen instead of presentation mode.
   */
  approval: {
    ...NONE,
    doubleTapZoom: true,
    undoRedo: true,
    presentationStage: true,
    readAloud: true,
    readerView: true,
    screenReaderText: true,
  },
  /**
   * The redesigned signing page: signing, moving and resizing the fields the sender allows, and the
   * read-only viewer tools of the company editor (go to page, bookmarks to jump to, measuring, find).
   */
  modernApproval: {
    ...NONE,
    bookmarks: true,
    goToPage: true,
    measureTool: true,
    doubleTapZoom: true,
    undoRedo: true,
    presentationStage: true,
    readAloud: true,
    readerView: true,
    screenReaderText: true,
    approvalMoveResize: true,
  },
} satisfies Record<string, PdfEditorFeatures>;

/**
 * The only tools a signer may ever get, whatever the screen asks for: reading, finding and moving
 * around the document, plus the signing page's own undo of filled values and field arranging.
 * Find and replace stays out, so the search bar only finds.
 */
export const SIGNING_TOOLS: readonly (keyof PdfEditorFeatures)[] = [
  'bookmarks',
  'doubleTapZoom',
  'goToPage',
  'measureTool',
  'presentationMode',
  'presentationStage',
  'readAloud',
  'readerView',
  'screenReaderText',
  'approvalMoveResize',
  'undoRedo',
  'search',
  'download',
  'print',
  'zoom',
  'thumbnails',
  'viewRotate',
  'pageNavigation',
  'fieldNavigation',
  'highlightFields',
  'highlightAllFields',
  'highlightEmptyFields',
];

/** The features with every tool that is not a signing tool switched off. */
export function signingFeatures(features: PdfEditorFeatures): PdfEditorFeatures {
  const result = { ...features };
  for (const key of Object.keys(result) as (keyof PdfEditorFeatures)[]) {
    result[key] = !!result[key] && SIGNING_TOOLS.includes(key);
  }
  return result;
}

/** The tools a screen gets: its own choice, narrowed by the environment switch. */
export function screenFeatures(
  environment: PdfEditorFeatures,
  screen: Partial<PdfEditorFeatures> | null | undefined
): PdfEditorFeatures {
  const result = { ...environment };
  for (const key of Object.keys(result) as (keyof PdfEditorFeatures)[]) {
    result[key] = !!environment[key] && (screen?.[key] ?? true);
  }
  return result;
}
/** The environment's switch for the watermark, read in an injection context. */
export function injectWatermarkOffered(): boolean {
  return inject(PDF_EDITOR_FEATURES).watermark;
}

/** The environment's switch for the cross-page seal, read in an injection context. */
export function injectCrossPageSealOffered(): boolean {
  return inject(PDF_EDITOR_FEATURES).crossPageSeal;
}

/** The environment's switch for the comparison report, read in an injection context. */
export function injectCompareReportOffered(): boolean {
  return inject(PDF_EDITOR_FEATURES).compareReport;
}

/** The environment's features with some changed, for specs. */
export function provideEditorFeatures(changes: Partial<PdfEditorFeatures>): Provider {
  return { provide: PDF_EDITOR_FEATURES, useValue: { ...ALL_PDF_EDITOR_FEATURES, ...changes } };
}
