import { PdfPageCanvasProblem } from './enums/page-canvas-problem.enum';
import { PdfWatchdogAction } from './enums/page-watchdog-action.enum';

/** pdf.js `RenderingStates`; the enum lives in the viewer chunk, which loads lazily. */
export const RENDERING_INITIAL = 0;
export const RENDERING_RUNNING = 1;
export const RENDERING_PAUSED = 2;
export const RENDERING_FINISHED = 3;

export interface PageCanvasState {
  renderingState: number | undefined;
  hasCanvas: boolean;
  canvasWidth: number;
  canvasHeight: number;
  /** Whether the canvas still hands out its 2D context; WebKit refuses one past its canvas memory. */
  hasContext: boolean;
  renderFailed: boolean;
  /**
   * The page has not started because the viewer is busy elsewhere: it draws one page at a time,
   * and a page scrolled into view waits behind the one being drawn.
   */
  waitingInLine: boolean;
}

/** What is wrong with the drawing of a page that is in view. */
export function pageCanvasProblem(state: PageCanvasState): PdfPageCanvasProblem {
  if (state.renderFailed) return PdfPageCanvasProblem.RenderError;
  if (state.renderingState === RENDERING_RUNNING || state.renderingState === RENDERING_PAUSED) {
    return PdfPageCanvasProblem.StillDrawing;
  }
  if (state.renderingState !== RENDERING_FINISHED) {
    return state.waitingInLine ? PdfPageCanvasProblem.StillDrawing : PdfPageCanvasProblem.NotDrawn;
  }
  if (!state.hasCanvas) return PdfPageCanvasProblem.NoCanvas;
  if (!state.canvasWidth || !state.canvasHeight) return PdfPageCanvasProblem.EmptyCanvas;
  if (!state.hasContext) return PdfPageCanvasProblem.NoContext;
  return PdfPageCanvasProblem.None;
}

/**
 * What the watchdog does about a page. A page is drawn again once per document, and the check
 * that follows a redraw (`isFinalCheck`) only reports, so the watchdog can never loop. A page
 * still drawing is left to finish: a heavy page is slow, not blank.
 */
export function watchdogAction(
  problem: PdfPageCanvasProblem,
  alreadyRedrawn: boolean,
  isFinalCheck: boolean
): PdfWatchdogAction {
  if (problem === PdfPageCanvasProblem.None) return PdfWatchdogAction.None;
  if (problem === PdfPageCanvasProblem.StillDrawing) {
    return isFinalCheck ? PdfWatchdogAction.None : PdfWatchdogAction.CheckAgain;
  }
  if (isFinalCheck) return PdfWatchdogAction.GiveUp;
  return alreadyRedrawn ? PdfWatchdogAction.GiveUp : PdfWatchdogAction.Redraw;
}

/** Whether the person should be told: a page stayed blank, or had to be drawn again to show. */
export function watchdogAlerts(action: PdfWatchdogAction): boolean {
  return action === PdfWatchdogAction.Redraw || action === PdfWatchdogAction.GiveUp;
}
