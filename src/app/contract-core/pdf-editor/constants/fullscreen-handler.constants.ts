import { InjectionToken } from '@angular/core';

/**
 * A host that shows the whole signing page full screen provides this, and the toolbar's full
 * screen button calls it instead of the presentation mode, so fields stay clickable and dialogs,
 * which open outside the editor, stay visible.
 */
export interface PdfFullscreenHandler {
  toggle(): void;
  /** Whether the page is full screen now; read from a signal so the toolbar's switch follows it. */
  active?(): boolean;
  /**
   * True for a focus layout offered beside presentation mode: presentation keeps its own button
   * and the switch shows next to it under labelKey.
   */
  keepsPresentation?: boolean;
  /** The switch's label; the full screen label when absent. */
  labelKey?: string;
}

export const PDF_FULLSCREEN_HANDLER = new InjectionToken<PdfFullscreenHandler | null>(
  'PDF_FULLSCREEN_HANDLER',
  { providedIn: 'root', factory: () => null }
);
