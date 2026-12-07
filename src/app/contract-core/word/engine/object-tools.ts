/**
 * Selecting and handling drawing objects in the view: one or several selected objects, a child of
 * a selected group, the move, resize and rotation handles, the selection box of Select Objects,
 * and the keys that act on the selection.
 */
import { Editor, ObjectRef } from './editor';
import { Pos } from './model';
import { Rect } from './xform';
import type { AlignMode } from './object-align';

export interface ObjectHost {
  readonly editor: Editor;
  readonly pages: HTMLElement;
  scale(): number;
  hit(x: number, y: number): Pos | null;
  editable(): boolean;
  /** Opens a text box's text, with the caret at the client point `at` when given; false when it has none. */
  enterShape(el: HTMLElement, at?: { x: number; y: number }): boolean;
  /** Gives the keyboard to the document, so keys after a press on an object reach it. */
  focus?(): void;
  /** The selection changed. */
  changed(): void;
  /**
   * Where to anchor floating objects dropped on another page at page height `y`: the start of a
   * body paragraph that shows on that page. Null when none does, and the drop stays on its page.
   */
  anchorOn?(pageEl: HTMLElement, y: number): Pos | null;
}

export interface ObjectBox extends Rect {
  el: HTMLElement;
  pageEl: HTMLElement;
}

export const SNAP = 15;
const NUDGE: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
export const same = (a: ObjectRef | null, b: ObjectRef | null) => !!a && !!b && a.pid === b.pid && a.index === b.index;

export class ObjectTools {
  primary: ObjectRef | null = null;
  others: ObjectRef[] = [];
  /** Index of the selected child in the selected group. */
  child: number | null = null;
  /** Select Objects: a drag on the page draws a selection box instead of selecting text. */
  selecting = false;
  private clicks = { time: 0, count: 0, x: 0, y: 0 };

  constructor(readonly host: ObjectHost) {}

  get all(): ObjectRef[] {
    return this.primary ? [this.primary, ...this.others] : [];
  }

  get ed(): Editor {
    return this.host.editor;
  }

  /** Selects one object (null clears); `add` toggles it in a multiple selection (Shift+click). */
  select(ref: ObjectRef | null, add = false) {
    if (add && ref && this.primary) {
      if (this.all.some((r) => same(r, ref))) {
        const rest = this.all.filter((r) => !same(r, ref));
        this.primary = rest[0] ?? null;
        this.others = rest.slice(1);
      } else this.others = [...this.others, ref];
      this.child = null;
    } else {
      if (same(ref, this.primary) && !this.others.length) return;
      this.primary = ref;
      this.others = [];
      this.child = null;
    }
    this.draw();
    this.host.changed();
  }

  /** Replaces the whole selection, after grouping or ungrouping. */
  setAll(refs: ObjectRef[]) {
    this.primary = refs[0] ?? null;
    this.others = refs.slice(1);
    this.child = null;
    this.draw();
    this.host.changed();
  }

  count(e: PointerEvent): number {
    const c = this.clicks;
    const now = Date.now();
    c.count = now - c.time < 450 && Math.abs(e.clientX - c.x) < 6 && Math.abs(e.clientY - c.y) < 6 ? c.count + 1 : 1;
    c.time = now;
    c.x = e.clientX;
    c.y = e.clientY;
    return c.count;
  }

  private found: { key: string; el: HTMLElement } | null = null;

  /** The object's element on its page: the one found last time while it is still on a page, else a search. */
  private elementOf(ref: ObjectRef): HTMLElement | null {
    const key = `${ref.pid}:${ref.index}`;
    if (this.found?.key === key && this.found.el.isConnected) return this.found.el;
    const el = this.host.pages.querySelector<HTMLElement>(`[data-obj="${key}"]`);
    this.found = el ? { key, el } : null;
    return el;
  }

  /** The object's box on its page in pixels, before it is turned. */
  box(ref: ObjectRef): ObjectBox | null {
    const e = this.elementOf(ref);
    const info = this.ed.objectInfo(ref);
    if (!e || !info) return null;
    const pageEl = e.closest<HTMLElement>('.dx-page')!;
    const pr = pageEl.getBoundingClientRect();
    // A turned box keeps its middle, so the middle of what shows is the middle of the box.
    const r = (e.classList.contains('dx-atom') ? e.firstElementChild! : e).getBoundingClientRect();
    const s = this.host.scale();
    const cx = (r.left + r.width / 2 - pr.left) / s;
    const cy = (r.top + r.height / 2 - pr.top) / s;
    return { el: e, pageEl, x: cx - info.widthPx / 2, y: cy - info.heightPx / 2, w: info.widthPx, h: info.heightPx };
  }

  private dragCode: Promise<typeof import('./object-drag')> | null = null;
  private loaded: typeof import('./object-drag') | null = null;
  /** The selection frames on the pages, so drawing them again needs no search of every page. */
  readonly frames: HTMLElement[] = [];

  /** Frames, handles, drags and commands load with the first selection. */
  drag() {
    this.dragCode ??= import('./object-drag').then((m) => (this.loaded = m));
    // Wrap changes build their XML in a module of their own; it loads alongside.
    void import('./object-make');
    return this.dragCode;
  }

  /** Draws the frames of the selection; they come once the frame code has loaded. */
  draw() {
    // A selected group loads the code that edits its children, ahead of a drag.
    if (this.primary && this.ed.objectInfo(this.primary)?.group) void this.ed.loadGroupOps();
    if (this.loaded) return this.loaded.drawFrames(this);
    if (this.primary) void this.drag().then((m) => m.drawFrames(this));
  }

  /** Draws a selection box from a press on a page; the floating objects wholly inside it are selected. */
  marquee(e: PointerEvent) {
    e.preventDefault();
    void this.drag().then((m) => m.marquee(this, e));
  }

  // ---- keys ----

  /** Alt+←/→ turn by 15°, Delete removes, Escape steps out of a child, then out of the selection. */
  key(e: KeyboardEvent): boolean {
    if (!this.primary) return false;
    if (e.key === 'Escape') {
      if (this.child !== null) {
        this.child = null;
        this.draw();
        this.host.changed();
      } else this.select(null);
      return true;
    }
    if (!this.host.editable()) return false;
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      void this.turnBy(e.key === 'ArrowLeft' ? -SNAP : SNAP);
      return true;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      void this.removeAll();
      return true;
    }
    const step = NUDGE[e.key];
    if (step && !e.altKey && !e.shiftKey && this.child === null && this.all.some((r) => this.ed.objectInfo(r)?.kind === 'anchor')) {
      const by = e.ctrlKey || e.metaKey ? 1 : 8;
      void this.nudge(step[0] * by, step[1] * by);
      return true;
    }
    return false;
  }

  /** Arrow keys move the selected floating objects, kept on their pages, as one undo step. */
  async nudge(dx: number, dy: number) {
    (await this.drag()).nudge(this, dx, dy);
  }

  /** Turns every selected object (or the selected child) by `by` degrees, as one undo step. */
  async turnBy(by: number) {
    (await this.drag()).turnBy(this, by);
  }

  /** Flips the selected objects (or the selected child) across their vertical or horizontal middle. */
  async flip(horizontal: boolean) {
    (await this.drag()).flip(this, horizontal);
  }

  /** Anchors the selected floating objects to the page, to their paragraph or to their character. */
  async anchorTo(mode: 'page' | 'paragraph' | 'character') {
    (await this.drag()).anchorTo(this, mode);
  }

  /** Aligns or distributes the selected floating objects. */
  async align(mode: AlignMode) {
    (await this.drag()).align(this, mode);
  }

  /** Removes the selected objects. */
  async removeAll() {
    (await this.drag()).removeAll(this);
  }
}
