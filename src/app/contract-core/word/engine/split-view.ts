import type { EditorView } from './view';
import { clampSplit } from './view-modes';
import { Cancel, scheduleFrame } from '../core/utils/schedule.util';

export interface SplitOptions {
  /** Share of the area the top pane takes, 0 to 1. */
  ratio: number;
  label: string;
  closeLabel: string;
  /** The divider was moved (on release, or per key press). */
  changed(ratio: number): void;
  /** The divider's Remove split button was pressed. */
  close(): void;
}

/** How far one arrow key press moves the divider. */
const KEY_STEP = 0.05;

/**
 * Word's Split window: a second scrolling pane under the page area, with a draggable divider. The
 * pane is a second EditorView over the same Editor (see EditorView's `lead`), so an edit in either
 * pane shows in both while each keeps its own scroll position.
 */
export class SplitView {
  readonly view: EditorView;
  readonly pane: HTMLElement;
  readonly bar: HTMLElement;
  private readonly stage: HTMLElement;
  private ratioNow: number;
  private readonly off: (() => void)[] = [];

  constructor(lead: EditorView, private readonly opts: SplitOptions) {
    const surface = lead.hostElement;
    this.stage = surface.parentElement!;
    this.ratioNow = clampSplit(opts.ratio);
    this.bar = document.createElement('div');
    this.bar.className = 'dx-split-bar';
    this.bar.tabIndex = 0;
    this.bar.setAttribute('role', 'separator');
    this.bar.setAttribute('aria-orientation', 'horizontal');
    this.bar.setAttribute('aria-label', opts.label);
    this.bar.setAttribute('aria-valuemin', '15');
    this.bar.setAttribute('aria-valuemax', '85');
    this.bar.dataset['testid'] = 'split-divider';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'dx-split-close';
    close.setAttribute('aria-label', opts.closeLabel);
    close.title = opts.closeLabel;
    close.dataset['testid'] = 'split-remove';
    this.bar.appendChild(close);
    this.pane = document.createElement('div');
    this.pane.className = `${surface.className} dx-split-pane`;
    this.pane.dataset['testid'] = 'split-pane';
    surface.after(this.bar, this.pane);
    this.stage.classList.add('dx-split');
    this.apply(this.ratioNow);
    this.view = lead.split(this.pane);
    this.bind(close);
  }

  get ratio(): number {
    return this.ratioNow;
  }

  setRatio(ratio: number) {
    this.apply(clampSplit(ratio));
    this.opts.changed(this.ratioNow);
  }

  dispose() {
    this.off.forEach((f) => f());
    this.view.dispose();
    this.bar.remove();
    this.pane.remove();
    this.stage.classList.remove('dx-split');
    this.stage.style.removeProperty('--dx-split-top');
  }

  private apply(ratio: number) {
    this.ratioNow = ratio;
    this.stage.style.setProperty('--dx-split-top', `${(ratio * 100).toFixed(2)}%`);
    this.bar.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  }

  private bind(close: HTMLButtonElement) {
    const on = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      target.addEventListener(type, fn);
      this.off.push(() => target.removeEventListener(type, fn));
    };
    on(close, 'click', () => this.opts.close());
    on(close, 'pointerdown', (e) => e.stopPropagation());
    let dragging = false;
    // The stage keeps its place while the divider moves, so it is measured once per drag.
    let box: DOMRect | null = null;
    let wanted: number | null = null;
    let frame: Cancel | null = null;
    const flush = () => {
      frame?.();
      frame = null;
      if (wanted !== null) this.apply(wanted);
      wanted = null;
    };
    this.off.push(() => frame?.());
    on(this.bar, 'pointerdown', (e) => {
      dragging = true;
      box = null;
      this.bar.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });
    on(this.bar, 'pointermove', (e) => {
      if (!dragging) return;
      box ??= this.stage.getBoundingClientRect();
      if (box.height <= 0) return;
      wanted = clampSplit((e.clientY - box.top) / box.height);
      frame ??= scheduleFrame(flush);
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      flush();
      this.opts.changed(this.ratioNow);
    };
    on(this.bar, 'pointerup', end);
    on(this.bar, 'pointercancel', end);
    on(this.bar, 'keydown', (e) => {
      const step = e.key === 'ArrowUp' ? -KEY_STEP : e.key === 'ArrowDown' ? KEY_STEP : 0;
      if (step) this.setRatio(this.ratioNow + step);
      else if (e.key === 'Home') this.setRatio(0);
      else if (e.key === 'End') this.setRatio(1);
      else if (e.key === 'Delete') this.opts.close();
      else return;
      e.preventDefault();
    });
  }
}
