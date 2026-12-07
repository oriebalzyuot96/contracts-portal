import { MatIconModule } from '@angular/material/icon';
import { presetStart } from '../../pdf-empty-page';
import { EMPTY_PAGE_PRESETS } from '../../constants/empty-page.constants';
import { type EmptyPagePreset } from '../../types/empty-page-preset.types';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { acceptSuggestion, suggestTop, suggestWords, wordBefore } from '../../pdf-text-suggest';
import { adjustHandles, dragHandle, handlePosition } from '../../features/shapes/shape-adjust';
import { type AdjustHandle } from '../../models/shapes-adjust-handle.model';
import { drawImage, drawTable, hasAdjust, setCell, shapeHoldsText, shapeTextRect } from '../../pdf-objects';
import { type ShapeStyle } from '../../models/objects-shape-style.model';
import { drawInk, drawNote } from '../../pdf-annotations';
import { type InkStroke } from '../../models/annotations-ink-stroke.model';
import { PdfFontMatchComponent } from '../font-match/pdf-font-match.component';
import { PdfOverflowComponent } from '../overflow/pdf-overflow.component';
import { ChartViewComponent } from '../../features/charts/components/chart-view/chart-view.component';
import { FeaturePanel } from '../../enums/editor-port-feature-panel.enum';
import { FeaturePanelsService } from '../../features/editor-port/feature-panels.service';
import { PdfShapeLive } from '../../features/shapes/components/shape-live/pdf-shape-live.component';
import { PdfTextService } from '../../services/text/pdf-text.service';
import { TextAlign } from '../../enums/text-align.enum';
import { TextDir } from '../../enums/text-dir.enum';
import { isApplyShortcut, isDuplicateShortcut, isEditPdfShortcut } from '../../pdf-edit-keys';
import { dragCarriesImage, imageFileOf, placeImageFile } from '../../pdf-image-drop';
import { snapRect } from '../../pdf-snap';
import { SNAP_PX } from '../../constants/snap.constants';
import { type SnapGuide } from '../../models/snap-guide.model';
import { cssFont, drawTextBox, textDirection } from '../../pdf-text-edit';
import { type PageTextLine } from '../../models/text-edit-page-text-line.model';
import { type TextBox } from '../../models/text-edit-text-box.model';
import {
  diffText,
  domMatchesRuns,
  htmlToRuns,
  paintRuns,
  splitParagraphRuns,
  readEditableText,
  runsOf,
  runsToHtml,
  sliceRuns,
} from '../../pdf-text-runs';

/** How far the arrow keys move a selected object, in points; with Shift, the bigger step. */
const OBJECT_NUDGE = 1;
const OBJECT_NUDGE_FAST = 10;

/** Keys that move the caret away from the word being typed, which ends its suggestions. */
const CARET_MOVES = new Set(['arrowleft', 'arrowright', 'home', 'end', 'pageup', 'pagedown']);

/** Where the focus may go from a new empty box without the box going away. */
const KEEPS_EMPTY_BOX = 'dc-pdf-text-toolbar, .cdk-overlay-container, [data-box]';

/**
 * Text editing on one page: every line of the page can be clicked to edit it, an empty spot adds a
 * new box, and each box can be typed in, moved by its grip and widened by its edge. A box not being
 * typed in shows exactly how it will be written into the PDF.
 */
@Component({
  selector: 'dc-pdf-text-layer',
  imports: [
    TranslateModule,
    MatIconModule,
    PdfShapeLive,
    ChartViewComponent,
    PdfFontMatchComponent,
    PdfOverflowComponent,
  ],
  templateUrl: './pdf-text-layer.component.html',
  styleUrl: './pdf-text-layer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(dragover)': 'onDragOver($event)', '(drop)': 'onDrop($event)' },
})
export class PdfTextLayerComponent {
  protected readonly TextDir = TextDir;
  readonly page = input.required<number>();
  readonly zoom = input.required<number>();

  protected readonly text = inject(PdfTextService);
  private readonly engine = inject(PdfEngine);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly lines = signal<readonly PageTextLine[]>([]);
  private readonly linesRead = signal(false);
  private readonly appFont = getComputedStyle(document.body).fontFamily;
  private readonly context = inject(PdfEditorContext);
  private readonly panels = inject(FeaturePanelsService, { optional: true });
  /** Words offered for the word being typed, under the caret. */
  protected readonly suggest = signal<{
    boxId: string;
    words: string[];
    index: number;
    left: number;
    top: number;
  } | null>(null);
  private suggestRun = 0;
  protected readonly previews = signal<Record<string, string>>({});
  private readonly previewKeys = new Map<string, string>();

  protected readonly boxes = computed(() =>
    this.text.boxes().filter(box => box.page === this.page())
  );
  /** A page with no text of its own and nothing added yet: the starting card shows. */
  protected readonly emptyPage = computed(
    () => this.linesRead() && !this.lines().length && !this.boxes().length
  );
  protected readonly emptyPresets = EMPTY_PAGE_PRESETS;

  /** Lines no box has been opened on yet. */
  protected readonly freeLines = computed(() => {
    const covers = this.boxes().flatMap(box => (box.cover ? [box.cover] : []));
    return this.lines().filter(
      line =>
        !covers.some(
          c =>
            c.x < line.x + line.width &&
            line.x < c.x + c.width &&
            c.y < line.y + line.height &&
            line.y < c.y + c.height
        )
    );
  });

  constructor() {
    // Read again for every document shown (undo, redo, a page edit), so no line of an older one is offered.
    let read = 0;
    effect(() => {
      const page = this.page();
      this.engine.documentRevision();
      const run = ++read;
      this.linesRead.set(false);
      void this.text.pageLines(page).then(lines => {
        if (run !== read) return;
        this.lines.set(lines);
        this.linesRead.set(true);
      });
    });
    effect(() => {
      if (this.context.features().autocomplete && this.text.suggestWords()) return;
      untracked(() => {
        this.suggestRun++;
        this.suggest.set(null);
      });
    });
    // Boxes not being typed in show the exact drawing; redrawn whenever a box changes.
    effect(() => {
      const boxes = this.boxes();
      const selected = this.text.selectedId();
      untracked(() => void this.refreshPreviews(boxes, selected));
    });
    // A newly selected box gets the caret, with its text in place.
    effect(() => {
      const id = this.text.selectedId();
      if (!id) return;
      setTimeout(() => {
        const el = this.host.querySelector<HTMLElement>(`[data-box="${id}"]`);
        if (!el) return this.focusObject(id);
        const box = this.text.boxes().find(b => b.id === id);
        if (box) this.paint(el, box);
        const point = this.text.caretPoint();
        if (point?.boxId === id) this.text.caretPoint.set(null);
        if (document.activeElement !== el) {
          el.focus({ preventScroll: true });
          if (!(point?.boxId === id && this.placeCaretAtPoint(el, point))) placeCaretAtEnd(el);
        }
      });
    });
    // A toolbar action that took the focus gives it back, with the caret where it was.
    effect(() => {
      if (!this.text.focusRequest()) return;
      untracked(() =>
        setTimeout(() => {
          const id = this.text.selectedId();
          const el = id && this.host.querySelector<HTMLElement>(`[data-box="${id}"]`);
          if (!el || document.activeElement === el) return;
          el.focus({ preventScroll: true });
          const at = this.text.selection();
          if (at?.boxId === id) placeCaretAt(el, at.end);
          else placeCaretAtEnd(el);
        })
      );
    });
    // Table cells show their text, except the one being typed in (its caret stays put).
    effect(() => {
      const tables = this.boxes().filter(b => b.kind === 'table' && b.table);
      this.text.selectedId();
      setTimeout(() => {
        for (const box of tables) {
          box.table!.rows.forEach((row, r) =>
            row.forEach((value, c) => {
              const cell = this.host.querySelector<HTMLElement>(
                `[data-cell="${box.id}:${r}:${c}"]`
              );
              if (
                cell &&
                cell !== document.activeElement &&
                (cell.innerText ?? cell.textContent ?? '').replace(/\n$/, '') !== value
              )
                cell.textContent = value;
            })
          );
        }
      });
    });
    // Text or formatting changed from outside the box (undo, toolbar, dictation, replace, lists): the box shows it.
    effect(() => {
      const box = this.text.selected();
      this.zoom();
      if (!box || box.page !== this.page()) return;
      const el = this.host.querySelector<HTMLElement>(`[data-box="${box.id}"]`);
      if (el) untracked(() => this.paint(el, box));
    });
    const onSelection = (): void => this.syncSelection();
    document.addEventListener('selectionchange', onSelection);
    this.destroyRef.onDestroy(() => document.removeEventListener('selectionchange', onSelection));
    inject(DestroyRef).onDestroy(() =>
      Object.values(this.previews()).forEach(url => URL.revokeObjectURL(url))
    );
  }

  protected dirOf(box: TextBox): 'ltr' | 'rtl' {
    return textDirection(box.text, box.style.dir);
  }

  /** The shape whose words are being typed (opened by double-clicking it). */
  protected readonly editingShape = signal<string | null>(null);

  /** Words can be typed in this shape: not a line or arrow, and shapes are saved as vectors. */
  protected shapeTextOn(box: TextBox): boolean {
    return (
      box.kind === 'shape' && this.context.features().vectorShapes && shapeHoldsText(box.shape)
    );
  }

  /** The shape can turn and be adjusted: only while shapes are saved as vectors. */
  protected shapeVector(): boolean {
    return this.context.features().vectorShapes;
  }

  protected shapeTurn(box: TextBox): string | null {
    const turn = box.shape?.rotation;
    return turn ? `rotate(${turn}deg)` : null;
  }

  /** The yellow diamonds of a shape, where they sit in its box in screen pixels. */
  protected adjustPoints(
    box: TextBox
  ): { key: string; left: number; top: number; handle: AdjustHandle }[] {
    if (!box.shape) return [];
    const z = this.zoom();
    return adjustHandles(box.shape).map(handle => {
      const [x, y] = handlePosition(box.shape!, handle, box.rect.width, box.rect.height);
      return { key: handle.key, left: x * z, top: y * z, handle };
    });
  }

  /** The pointer in the shape's own box, undoing the turn the shape has. */
  private shapePoint(box: TextBox, e: PointerEvent): { x: number; y: number } | null {
    const frame = this.host.querySelector<HTMLElement>(`[data-frame="${box.id}"]`);
    if (!frame) return null;
    const r = frame.getBoundingClientRect();
    const turn = ((box.shape?.rotation ?? 0) * Math.PI) / 180;
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const z = this.zoom();
    return {
      x: (dx * Math.cos(turn) + dy * Math.sin(turn)) / z + box.rect.width / 2,
      y: (-dx * Math.sin(turn) + dy * Math.cos(turn)) / z + box.rect.height / 2,
    };
  }

  /** Follows the pointer with a change to the shape; the whole drag is one step back. */
  private dragShape(
    box: TextBox,
    event: PointerEvent,
    next: (e: PointerEvent, shape: ShapeStyle) => ShapeStyle | null
  ): void {
    if (event.button > 0 || !box.shape) return;
    event.preventDefault();
    event.stopPropagation();
    this.text.selectedId.set(box.id);
    let recorded = false;
    const move = (e: PointerEvent): void => {
      if (e.pointerId !== event.pointerId) return;
      const current = this.text.boxes().find(b => b.id === box.id);
      const shape = current?.shape && next(e, current.shape);
      if (!shape) return;
      if (!recorded) {
        recorded = true;
        this.text.update(box.id, { shape });
      } else this.text.boxes.update(list => list.map(b => (b.id === box.id ? { ...b, shape } : b)));
    };
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== event.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  protected dragAdjust(box: TextBox, handle: AdjustHandle, event: PointerEvent): void {
    this.dragShape(box, event, (e, shape) => {
      const at = this.shapePoint(box, e);
      return at ? dragHandle(shape, handle, at.x, at.y, box.rect.width, box.rect.height) : null;
    });
  }

  protected dragRotate(box: TextBox, event: PointerEvent): void {
    this.dragShape(box, event, (e, shape) => {
      const frame = this.host.querySelector<HTMLElement>(`[data-frame="${box.id}"]`);
      if (!frame) return null;
      const r = frame.getBoundingClientRect();
      const angle =
        (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) /
          Math.PI +
        90;
      const snapped = e.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
      return { ...shape, rotation: ((snapped % 360) + 360) % 360 };
    });
  }

  /** Where a shape's words sit inside its box, in screen pixels. */
  protected shapeRoom(box: TextBox): { left: number; top: number; width: number; height: number } {
    const room = shapeTextRect(box.shape!, box.rect);
    const z = this.zoom();
    return {
      left: (room.x - box.rect.x) * z,
      top: (room.y - box.rect.y) * z,
      width: room.width * z,
      height: room.height * z,
    };
  }

  /** Opens the chart's data dialog on this box. */
  private openChart(box: TextBox): void {
    this.text.chartEditId.set(box.id);
    this.panels?.show(FeaturePanel.Chart);
  }

  protected openShapeText(box: TextBox): void {
    if (box.kind === 'chart') {
      this.openChart(box);
      return;
    }
    if (!this.shapeTextOn(box)) return;
    this.editingShape.set(box.id);
    setTimeout(() => {
      const el = this.host.querySelector<HTMLElement>(`[data-box="${box.id}"]`);
      el?.focus({ preventScroll: true });
      if (el) placeCaretAtEnd(el);
    });
  }

  protected fontOf(box: TextBox): string {
    return cssFont(box.style, box.style.size * this.zoom(), this.appFont);
  }

  /** IME composition is under way; the model catches up when it ends. */
  protected composing = false;

  /**
   * Shows a box's runs in its editable, unless the spans already show them (typing inside a span
   * needs nothing). When the editable has the focus, the remembered caret or selection comes back.
   */
  private paint(el: HTMLElement, box: TextBox): void {
    if (this.composing) return;
    const gap = Math.max(0, box.style.paragraphSpacing ?? 0) * this.zoom();
    const runs = gap > 0 ? splitParagraphRuns(runsOf(box)) : runsOf(box);
    const signature = `${this.zoom()}|${JSON.stringify(box.style)}`;
    if (el.dataset['look'] === signature && domMatchesRuns(el, runs, gap)) return;
    paintRuns(el, runs, box.style, this.zoom(), this.appFont, gap);
    el.dataset['look'] = signature;
    if (document.activeElement !== el) return;
    const sel = this.text.selection();
    if (sel?.boxId === box.id)
      placeRange(el, Math.min(sel.start, box.text.length), Math.min(sel.end, box.text.length));
    else placeCaretAtEnd(el);
  }

  /** Keeps the service's caret and selection in step with the editable being typed in. */
  private syncSelection(): void {
    const selection = getSelection();
    const node = selection?.rangeCount ? selection.anchorNode : null;
    const el = node
      ? (node.nodeType === Node.ELEMENT_NODE
          ? (node as Element)
          : node.parentElement
        )?.closest<HTMLElement>('[data-box]')
      : null;
    if (!el || !this.host.contains(el)) return;
    const id = el.getAttribute('data-box');
    if (!id || id !== this.text.selectedId()) return;
    const { start, end } = selectionOffsets(el);
    const current = this.text.selection();
    if (current?.boxId !== id || current.start !== start || current.end !== end)
      this.text.selection.set({ boxId: id, start, end });
  }

  /** The browser's own formatting and history commands would bypass the runs; Word's keys go through the model. */
  protected onBeforeInput(event: Event): void {
    const type = (event as InputEvent).inputType ?? '';
    if (type.startsWith('format') || type.startsWith('history')) event.preventDefault();
  }

  /** Copies the selected runs as rich text and plain text; cutting also removes them. */
  protected onCopy(box: TextBox, event: ClipboardEvent, cut: boolean): void {
    const el = event.currentTarget as HTMLElement;
    const current = this.text.boxes().find(b => b.id === box.id);
    if (!current || !event.clipboardData) return;
    const { start, end } = selectionOffsets(el);
    if (end <= start) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', current.text.slice(start, end));
    event.clipboardData.setData(
      'text/html',
      runsToHtml(sliceRuns(runsOf(current), start, end), current.style)
    );
    if (cut) {
      this.text.editText(current.id, start, end, '');
      this.paint(el, this.text.boxes().find(b => b.id === current.id)!);
    }
  }

  /** Pastes rich text through the sanitizer, plain text in the caret's look; never the clipboard's HTML itself. */
  protected onPaste(box: TextBox, event: ClipboardEvent): void {
    const data = event.clipboardData;
    if (!data) return;
    event.preventDefault();
    const el = event.currentTarget as HTMLElement;
    const { start, end } = selectionOffsets(el);
    this.text.selection.set({ boxId: box.id, start, end });
    const html = data.getData('text/html');
    const plain = data.getData('text/plain').replace(/\r\n?/g, '\n');
    const runs = html ? htmlToRuns(html) : [];
    if (runs.length) this.text.insertRuns(runs);
    else if (plain) this.text.insertText(plain);
    const current = this.text.boxes().find(b => b.id === box.id);
    if (current) this.paint(el, current);
  }

  /** Opens a line, with the caret where it was pressed (`at`, page points) or at its end. */
  protected openLine(line: PageTextLine, at?: { x: number; y: number }): void {
    const box = this.text.openLine(this.page(), line);
    if (!box) return;
    if (this.text.painterStyle()) this.text.paintBox(box.id);
    else if (at) this.text.caretPoint.set({ boxId: box.id, ...at });
  }

  /**
   * A line opens on the press itself, not on the click after it: the box being typed in closes
   * and the pressed line opens with one press, even when closing the box moves what is under the
   * pointer before the button comes back up.
   */
  protected onLineDown(line: PageTextLine, event: PointerEvent): void {
    event.stopPropagation();
    if (event.button > 0) return;
    event.preventDefault();
    this.openLine(line, this.pointOf(event));
  }

  /** The line that is the page's one Tab stop; the arrow keys move between lines. */
  protected readonly activeLine = signal(0);

  protected lineTabbable(index: number): boolean {
    return this.page() === this.engine.currentPage() && index === this.activeLine();
  }

  protected onLineKey(event: KeyboardEvent, index: number): void {
    if (event.key === 'Escape' || event.key === 'F6') {
      event.preventDefault();
      document
        .querySelector<HTMLElement>('.toolbar-editor button, .toolbar-editor input, [role="toolbar"] button')
        ?.focus();
      return;
    }
    const lines = Array.from(this.host.querySelectorAll<HTMLElement>('.tl-line'));
    const target =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? index + 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? lines.length - 1
              : -1;
    if (target < 0 || target >= lines.length) return;
    event.preventDefault();
    this.activeLine.set(target);
    lines[target].focus();
  }

  /** Enter or Space on a focused line; a pointer's click was already handled on its press. */
  protected onLineClick(line: PageTextLine, event: MouseEvent): void {
    if (event.detail === 0) this.openLine(line);
  }

  /** A pointer position as page points of this page. */
  private pointOf(event: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = this.host.getBoundingClientRect();
    const zoom = this.zoom();
    return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
  }

  /** Puts the caret in `el` at a page point, kept inside the box; false when the browser cannot tell. */
  private placeCaretAtPoint(el: HTMLElement, point: { x: number; y: number }): boolean {
    const host = this.host.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const zoom = this.zoom();
    const x = Math.min(Math.max(host.left + point.x * zoom, box.left + 1), box.right - 1);
    const y = Math.min(Math.max(host.top + point.y * zoom, box.top + 1), box.bottom - 1);
    const doc = document as Document & {
      caretPositionFromPoint?: (
        x: number,
        y: number
      ) => { offsetNode: Node; offset: number } | null;
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
    };
    let range: Range | null = null;
    const position = doc.caretPositionFromPoint?.(x, y);
    if (position) {
      range = document.createRange();
      range.setStart(position.offsetNode, position.offset);
      range.collapse(true);
    } else range = doc.caretRangeFromPoint?.(x, y) ?? null;
    if (!range || !el.contains(range.startContainer)) return false;
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return true;
  }

  protected select(box: TextBox): void {
    if (this.text.paintBox(box.id)) return;
    this.text.selectedId.set(box.id);
  }

  /**
   * A press on a box selects it; a picture, shape or other object also takes the keyboard and
   * moves with the pointer from anywhere on it, not only from its grip.
   */
  protected onBoxDown(box: TextBox, event: PointerEvent): void {
    event.stopPropagation();
    this.suggest.set(null);
    if (this.text.painterStyle() || !this.isObject(box)) return this.select(box);
    this.select(box);
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    this.drag(box, event, 'move');
  }

  /**
   * Delete removes the selected object, the arrows nudge it (Shift for a bigger step), Ctrl+D
   * duplicates it, Ctrl+Enter applies, Escape lets it go.
   */
  protected onObjectKey(box: TextBox, event: KeyboardEvent): void {
    if (event.target !== event.currentTarget) return;
    if (isDuplicateShortcut(event) || isApplyShortcut(event)) {
      event.preventDefault();
      event.stopPropagation();
      if (isApplyShortcut(event)) void this.text.apply();
      else this.text.duplicate(box.id);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (box.kind === 'chart' && event.key === 'Enter') {
      this.openChart(box);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (this.shapeTextOn(box) && (event.key === 'Enter' || event.key.length === 1)) {
      // Typing on a selected shape writes in it, as in Word; Enter opens it at the end.
      this.openShapeText(box);
      if (event.key !== 'Enter') this.text.insertText(event.key);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const step = event.shiftKey ? OBJECT_NUDGE_FAST : OBJECT_NUDGE;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const arrow = arrows[event.key];
    if (event.key === 'Delete' || event.key === 'Backspace') this.text.remove(box.id);
    else if (event.key === 'Escape') {
      (event.currentTarget as HTMLElement).blur();
      this.text.selectedId.set(null);
    } else if (arrow) {
      const size = this.engine.pageSize(this.page()) ?? { width: 9999, height: 9999 };
      const r = this.text.boxes().find(b => b.id === box.id)?.rect ?? box.rect;
      const x = Math.max(0, Math.min(r.x + arrow[0], size.width - r.width));
      const y = Math.max(0, Math.min(r.y + arrow[1], size.height - r.height));
      this.text.update(box.id, { rect: { ...r, x, y } });
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  /**
   * A newly selected object (just added, pasted or duplicated) takes the keyboard, so Delete, the
   * arrows and Ctrl+D act on it at once; the focus stays where it is when it is already inside it.
   */
  private focusObject(id: string): void {
    const el = this.host.querySelector<HTMLElement>(`[data-object="${id}"]`);
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
  }

  /** Boxes with a fixed height that keep their size (not text that grows with its lines). */
  protected isObject(box: TextBox): boolean {
    return !!box.kind && box.kind !== 'text' && box.kind !== 'table';
  }

  /** Objects that can be resized from their corner (pen strokes keep their drawn size). */
  protected resizable(box: TextBox): boolean {
    return this.isObject(box) && box.kind !== 'ink';
  }

  /** The stroke being drawn, as SVG points in screen pixels of this page. */
  protected readonly liveStroke = signal<{
    points: string;
    color: string;
    width: number;
    highlighter: boolean;
  } | null>(null);

  /** Draws one stroke with the pen in hand, from press to release, then hands it to the page's pen box. */
  private drawStroke(event: PointerEvent): void {
    const tool = this.text.inkTool();
    if (!tool) return;
    const rect = this.host.getBoundingClientRect();
    const zoom = this.zoom();
    const points: { x: number; y: number }[] = [];
    const add = (e: PointerEvent) => {
      const x = (e.clientX - rect.left) / zoom;
      const y = (e.clientY - rect.top) / zoom;
      const last = points[points.length - 1];
      if (last && Math.hypot(last.x - x, last.y - y) < 0.8) return;
      // A highlighter stays on the line it started on, like a real marker run along the text.
      points.push(tool.highlighter && points.length ? { x, y: points[0].y } : { x, y });
      this.liveStroke.set({
        points: points.map(p => p.x * zoom + ',' + p.y * zoom).join(' '),
        color: tool.color,
        width: tool.width,
        highlighter: tool.highlighter,
      });
    };
    add(event);
    const move = (e: PointerEvent) => add(e);
    const detach = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    const stopOnDestroy = this.destroyRef.onDestroy(detach);
    const up = () => {
      detach();
      stopOnDestroy();
      this.liveStroke.set(null);
      const stroke: InkStroke = {
        points,
        color: tool.color,
        width: tool.width,
        highlighter: tool.highlighter,
      };
      this.text.addInkStroke(this.page(), stroke);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  protected startWith(preset: EmptyPagePreset): void {
    if (preset === 'table') {
      this.text.addTable(3, 3);
      return;
    }
    const size = this.engine.pageSize(this.page()) ?? { width: 595, height: 842 };
    const start = presetStart(preset, size);
    const box = this.text.addAt(this.page(), start.at);
    if (Object.keys(start.style).length) {
      this.text.update(box.id, { style: { ...box.style, ...start.style } });
    }
    this.text.returnFocus();
  }

  protected onSurfaceDown(event: PointerEvent): void {
    if (event.button > 0) return;
    event.stopPropagation();
    event.preventDefault();
    if (this.text.inkTool()) {
      this.drawStroke(event);
      return;
    }
    const typing = document.activeElement;
    if (typing instanceof HTMLElement && this.host.contains(typing)) typing.blur();
    const rect = this.host.getBoundingClientRect();
    const zoom = this.zoom();
    if (this.text.noteColor()) {
      this.text.placeNote({
        page: this.page(),
        x: (event.clientX - rect.left) / zoom,
        y: (event.clientY - rect.top) / zoom,
      });
      return;
    }
    this.text.addAt(this.page(), {
      x: (event.clientX - rect.left) / zoom,
      y: (event.clientY - rect.top) / zoom,
    });
  }

  /**
   * The model stays in charge while typing: the new plain text is read back, the edit found
   * against the old text around the caret, applied to the runs, and the spans repainted if the
   * browser put the text somewhere the runs do not say.
   */
  protected onInput(box: TextBox, event: Event): void {
    if (this.composing || (event as InputEvent).isComposing) return;
    const el = event.currentTarget as HTMLElement;
    const current = this.text.boxes().find(b => b.id === box.id);
    if (!current) return;
    const value = readEditableText(el);
    const caret = selectionOffsets(el).end;
    if (value !== current.text) {
      const edit = diffText(current.text, value, caret);
      this.text.editText(current.id, edit.start, edit.end, edit.inserted, {
        ...current.rect,
        height: el.offsetHeight / this.zoom(),
      });
    }
    const updated = this.text.boxes().find(b => b.id === box.id);
    if (updated) this.paint(el, updated);
    void this.updateSuggestions(box.id, el);
  }

  /** A cell was typed in: its text goes into the table. */
  protected onCell(box: TextBox, row: number, col: number, event: Event): void {
    const value = ((event.target as HTMLElement).innerText ?? '').replace(/\n$/, '');
    const current = this.text.boxes().find(b => b.id === box.id);
    if (current?.table)
      this.text.update(box.id, { table: setCell(current.table, row, col, value) }, true);
  }

  /** Tab and Shift+Tab walk the cells (Tab in the last one adds a row); the rest are the box's keys. */
  protected onCellKey(box: TextBox, row: number, col: number, event: KeyboardEvent): void {
    const plainTab = event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey;
    if (!plainTab) return this.onKey(box, event);
    event.preventDefault();
    event.stopPropagation();
    const next = this.text.moveInTable(box.id, row, col, event.shiftKey);
    if (next) this.focusCell(box.id, next.row, next.col);
  }

  /** Spreadsheet or CSV text pasted into a cell fills the cells from there; other text pastes as typed. */
  protected onCellPaste(box: TextBox, row: number, col: number, event: ClipboardEvent): void {
    const plain = event.clipboardData?.getData('text/plain') ?? '';
    if (!this.text.pasteInTable(box.id, row, col, plain)) return;
    event.preventDefault();
    const cell = event.currentTarget as HTMLElement;
    const value = this.text.boxes().find(b => b.id === box.id)?.table?.rows[row]?.[col];
    if (value !== undefined) cell.textContent = value;
  }

  private focusCell(boxId: string, row: number, col: number, tries = 3): void {
    setTimeout(() => {
      const cell = this.host.querySelector<HTMLElement>(`[data-cell="${boxId}:${row}:${col}"]`);
      if (!cell) return tries > 1 ? this.focusCell(boxId, row, col, tries - 1) : undefined;
      cell.focus();
      placeCaretAtEnd(cell);
    }, 20);
  }

  /** Looks up completions for the word before the caret, from the PDF's words and common ones. */
  private async updateSuggestions(boxId: string, el: HTMLElement): Promise<void> {
    const run = ++this.suggestRun;
    if (!this.context.features().autocomplete || !this.text.suggestWords()) {
      return this.suggest.set(null);
    }
    const caret = caretOffset(el);
    const text = readEditableText(el);
    const { prefix } = wordBefore(text, caret);
    if (prefix.length < 2) return this.suggest.set(null);
    const words = suggestWords(prefix, await this.text.documentWords());
    if (run !== this.suggestRun) return;
    const rect = getSelection()?.rangeCount
      ? getSelection()!.getRangeAt(0).getBoundingClientRect()
      : null;
    const host = this.host.getBoundingClientRect();
    if (!words.length || !rect) return this.suggest.set(null);
    this.suggest.set({
      boxId,
      words,
      index: 0,
      left: rect.left - host.left,
      top:
        suggestTop(
          rect.top,
          rect.bottom,
          window.innerHeight - (document.querySelector('.footer-fixed')?.getBoundingClientRect().height ?? 0)
        ) - host.top,
    });
  }

  /** Puts the chosen word in place of the one being typed, with the caret after it. */
  protected accept(index: number): void {
    const s = this.suggest();
    const el = s && this.host.querySelector<HTMLElement>(`[data-box="${s.boxId}"]`);
    if (!s || !el) return;
    const current = this.text.boxes().find(b => b.id === s.boxId);
    if (!current) return;
    const caret = caretOffset(el);
    const done = acceptSuggestion(current.text, caret, s.words[index]);
    const edit = diffText(current.text, done.text, done.caret);
    this.text.editText(s.boxId, edit.start, edit.end, edit.inserted);
    this.text.selection.set({ boxId: s.boxId, start: done.caret, end: done.caret });
    const updated = this.text.boxes().find(b => b.id === s.boxId);
    if (updated) this.paint(el, updated);
    placeCaretAt(el, done.caret);
    this.suggest.set(null);
  }

  /**
   * A new box left without any text goes away when the focus leaves it for the page or anything
   * else; it stays while the focus is on the text ribbon or one of its lists (a font picked for
   * the box before typing), and when the whole window lost the focus.
   */
  protected onEditableBlur(box: TextBox, event: FocusEvent): void {
    this.suggest.set(null);
    if (!document.hasFocus() || box.id !== this.text.selectedId()) return;
    const current = this.text.boxes().find(b => b.id === box.id);
    if (!current || current.cover || current.text.trim()) return;
    const next = event.relatedTarget;
    if (next instanceof Element && next.closest(KEEPS_EMPTY_BOX)) return;
    this.text.selectedId.set(null);
  }

  /** Word's shortcuts for the box being typed in; Escape stops typing. */
  protected onKey(box: TextBox, event: KeyboardEvent): void {
    const altGraph = event.getModifierState?.('AltGraph') ?? false;
    const mod = (event.ctrlKey || event.metaKey) && !altGraph;
    const key = event.key.toLowerCase();
    const redoing = key === 'y' || event.shiftKey;
    if (isEditPdfShortcut(event)) return;
    if (
      mod &&
      (key === 'z' || key === 'y') &&
      !(redoing ? this.text.canRedo() : this.text.canUndo())
    )
      return;
    event.stopPropagation();
    if (CARET_MOVES.has(key)) this.suggest.set(null);
    const s = this.suggest();
    if (s && s.boxId === box.id && !mod) {
      if (key === 'tab') {
        event.preventDefault();
        return this.accept(s.index);
      }
      if (key === 'arrowdown' || key === 'arrowup') {
        event.preventDefault();
        const step = key === 'arrowdown' ? 1 : -1;
        this.suggest.set({ ...s, index: (s.index + step + s.words.length) % s.words.length });
        return;
      }
    }
    if (isApplyShortcut(event)) {
      event.preventDefault();
      void this.text.apply();
      return;
    }
    const editable = box.kind !== 'table' ? (event.currentTarget as HTMLElement) : null;
    if (editable) this.syncSelection();
    const toggle = (name: 'bold' | 'italic' | 'underline'): void => {
      event.preventDefault();
      this.text.toggleFlag(name);
    };
    if (editable && key === 'enter' && !mod && !event.isComposing) {
      event.preventDefault();
      const current = this.text.boxes().find(b => b.id === box.id);
      if (!current) return;
      const { start, end } = selectionOffsets(editable);
      this.text.editText(current.id, start, end, '\n');
      const updated = this.text.boxes().find(b => b.id === box.id);
      if (updated) this.paint(editable, updated);
      return;
    }
    if (mod && (key === 'z' || key === 'y')) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) this.text.redo();
      else this.text.undo();
      return;
    }
    if (mod && key === 'h') {
      event.preventDefault();
      this.text.findOpen.set(true);
      return;
    }
    if (mod && key === 'b') return toggle('bold');
    if (mod && key === 'i') return toggle('italic');
    if (mod && key === 'u') return toggle('underline');
    if (mod && (key === 'l' || key === 'e' || key === 'r' || key === 'j')) {
      event.preventDefault();
      const align = {
        l: TextAlign.Start,
        e: TextAlign.Center,
        r: TextAlign.End,
        j: TextAlign.Justify,
      } as const;
      this.text.setStyle({ align: align[key as keyof typeof align] });
      return;
    }
    if (mod && (key === ']' || key === '[')) {
      event.preventDefault();
      const size = this.text.runState()?.size;
      const from = typeof size === 'number' ? size : box.style.size;
      this.text.setStyle({ size: Math.max(4, Math.min(144, from + (key === ']' ? 1 : -1))) });
      return;
    }
    // One Escape closes the box, word suggestions included, and keeps what was typed.
    if (key === 'escape' && !event.isComposing) {
      event.preventDefault();
      this.suggest.set(null);
      (event.target as HTMLElement).blur();
      this.text.selectedId.set(null);
    }
  }

  /** The guides a box being moved lines up with: the page's centre lines, other boxes' edges. */
  protected readonly snapGuides = signal<readonly SnapGuide[]>([]);

  protected onDragOver(event: DragEvent): void {
    if (!dragCarriesImage(event.dataTransfer)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  /** A picture dropped on the page goes where it was dropped. */
  protected onDrop(event: DragEvent): void {
    const file = imageFileOf(event.dataTransfer);
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    void placeImageFile(this.text, file, { page: this.page(), ...this.pointOf(event) });
  }

  /** Moves a box by its grip (lining up with guides, Alt to move freely), or widens it by its edge, kept on the page. */
  protected drag(box: TextBox, event: PointerEvent, mode: 'move' | 'width' | 'size'): void {
    if (event.button > 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.text.selectedId.set(box.id);
    const start = { x: event.clientX, y: event.clientY };
    const rect = box.rect;
    const size = this.engine.pageSize(this.page()) ?? { width: 9999, height: 9999 };
    const rtl = getComputedStyle(this.host).direction === 'rtl';
    const others = this.text
      .boxes()
      .filter(b => b.page === box.page && b.id !== box.id)
      .map(b => b.rect);
    // The whole drag is one step back: the first change is recorded, the rest only follow the pointer.
    let recorded = false;
    const put = (next: TextBox['rect']): void => {
      if (!recorded) {
        recorded = true;
        this.text.update(box.id, { rect: next });
      } else
        this.text.boxes.update(list => list.map(b => (b.id === box.id ? { ...b, rect: next } : b)));
    };
    const move = (e: PointerEvent): void => {
      if (e.pointerId !== event.pointerId) return;
      const dx = (e.clientX - start.x) / this.zoom();
      const dy = (e.clientY - start.y) / this.zoom();
      if (mode === 'move') {
        const x = Math.max(0, Math.min(rect.x + dx, size.width - rect.width));
        const y = Math.max(0, Math.min(rect.y + dy, size.height - rect.height));
        if (e.altKey) {
          this.snapGuides.set([]);
          put({ ...rect, x, y });
        } else {
          const snapped = snapRect({ ...rect, x, y }, others, size, SNAP_PX / this.zoom());
          this.snapGuides.set(snapped.guides);
          put(snapped.rect);
        }
      } else if (mode === 'size') {
        // Pictures keep their proportions; shapes stretch freely, or keep them with Shift.
        const growX = rtl ? -dx : dx;
        let width = Math.max(8, rect.width + growX);
        let height = Math.max(8, rect.height + dy);
        if (box.kind === 'image' || e.shiftKey) height = width * (rect.height / rect.width);
        width = Math.min(width, rtl ? rect.x + rect.width : size.width - rect.x);
        height = Math.min(height, size.height - rect.y);
        const x = rtl ? rect.x + rect.width - width : rect.x;
        put({ ...rect, x, width, height });
      } else if (rtl) {
        const left = Math.max(0, Math.min(rect.x + dx, rect.x + rect.width - 20));
        put({ ...rect, x: left, width: rect.x + rect.width - left });
      } else {
        put({ ...rect, width: Math.max(20, Math.min(rect.width + dx, size.width - rect.x)) });
      }
    };
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== event.pointerId) return;
      this.snapGuides.set([]);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  private async refreshPreviews(boxes: readonly TextBox[], selected: string | null): Promise<void> {
    const next = { ...this.previews() };
    let changed = false;
    for (const box of boxes) {
      if (box.kind === 'redact' || box.kind === 'link' || box.kind === 'shape' || box.kind === 'chart')
        continue;
      if (box.kind === 'image' || box.kind === 'ink' || box.kind === 'note') {
        // Pen strokes, notes and turned or cropped pictures show their drawing; plain pictures their file.
        if (box.kind === 'image' && !hasAdjust(box.image)) {
          if (next[box.id]) {
            URL.revokeObjectURL(next[box.id]);
            delete next[box.id];
            changed = true;
          }
          continue;
        }
        if (box.kind === 'note' && box.id === selected) continue;
        const key = JSON.stringify([
          box.kind,
          box.ink,
          box.note,
          box.kind === 'image' ? { ...box.image, src: box.image?.src.slice(-40) } : null,
          box.rect.width,
          box.rect.height,
        ]);
        if (this.previewKeys.get(box.id) === key && next[box.id]) continue;
        try {
          const scale = 2 * (devicePixelRatio || 1);
          const png =
            box.kind === 'ink'
              ? await drawInk(box.ink ?? [], box.rect.width, box.rect.height)
              : box.kind === 'note'
                ? await drawNote(box.note!, box.rect.width, box.rect.height, this.appFont)
                : await drawImage(
                    box.image!.src,
                    box.rect.width,
                    box.rect.height,
                    box.image!.opacity,
                    scale,
                    box.image
                  );
          if (next[box.id]) URL.revokeObjectURL(next[box.id]);
          next[box.id] = URL.createObjectURL(new Blob([png as BlobPart], { type: 'image/png' }));
          this.previewKeys.set(box.id, key);
          changed = true;
        } catch {
          // The box stays outlined without its drawing.
        }
        continue;
      }
      if (box.id === selected) continue;
      if (box.kind === 'table') {
        const key = JSON.stringify([box.table, box.style, box.rect.width]);
        if (this.previewKeys.get(box.id) === key && next[box.id]) continue;
        try {
          const drawn = await drawTable(
            box.table!,
            box.rect.width,
            box.style,
            this.appFont,
            2 * (devicePixelRatio || 1)
          );
          if (next[box.id]) URL.revokeObjectURL(next[box.id]);
          next[box.id] = URL.createObjectURL(
            new Blob([drawn.png as BlobPart], { type: 'image/png' })
          );
          this.previewKeys.set(box.id, key);
          changed = true;
        } catch {
          // The table stays editable cells, which show the same words.
        }
        continue;
      }
      const key = JSON.stringify([box.text, box.style, box.runs ?? null, box.rect.width]);
      if (this.previewKeys.get(box.id) === key && next[box.id]) continue;
      if (!box.text.trim()) {
        if (next[box.id]) {
          URL.revokeObjectURL(next[box.id]);
          delete next[box.id];
          changed = true;
        }
        continue;
      }
      try {
        const drawn = await drawTextBox(box, this.appFont, 2 * (devicePixelRatio || 1));
        if (next[box.id]) URL.revokeObjectURL(next[box.id]);
        next[box.id] = URL.createObjectURL(
          new Blob([drawn.png as BlobPart], { type: 'image/png' })
        );
        this.previewKeys.set(box.id, key);
        changed = true;
      } catch {
        // Without a preview the box stays editable text, which shows the same words.
      }
    }
    for (const id of Object.keys(next)) {
      if (!boxes.some(box => box.id === id)) {
        URL.revokeObjectURL(next[id]);
        delete next[id];
        changed = true;
      }
    }
    if (changed) this.previews.set(next);
  }
}

/** Characters from the start of the box to the caret. */
function caretOffset(el: HTMLElement): number {
  const selection = getSelection();
  if (!selection?.rangeCount) return el.innerText.length;
  const range = selection.getRangeAt(0).cloneRange();
  range.selectNodeContents(el);
  range.setEnd(selection.getRangeAt(0).endContainer, selection.getRangeAt(0).endOffset);
  return range.toString().length;
}

/** Puts the caret `offset` characters into the box. */
function placeCaretAt(el: HTMLElement, offset: number): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = offset;
  let node = walker.nextNode() as Text | null;
  while (node) {
    if (left <= node.length) {
      const range = document.createRange();
      range.setStart(node, left);
      range.collapse(true);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    left -= node.length;
    node = walker.nextNode() as Text | null;
  }
  placeCaretAtEnd(el);
}

function placeCaretAtEnd(el: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** The selection inside the box as character offsets; the end of the text when it is elsewhere. */
function selectionOffsets(el: HTMLElement): { start: number; end: number } {
  const selection = getSelection();
  if (
    !selection?.rangeCount ||
    !el.contains(selection.getRangeAt(0).startContainer) ||
    !el.contains(selection.getRangeAt(0).endContainer)
  ) {
    const length = readEditableText(el).length;
    return { start: length, end: length };
  }
  const range = selection.getRangeAt(0);
  const before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  return { start, end: start + range.toString().length };
}

/** The text node and offset `offset` characters into the box; at a span edge, the end of the span before. */
function pointAt(el: HTMLElement, offset: number): { node: Node; offset: number } | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = offset;
  let node = walker.nextNode() as Text | null;
  while (node) {
    if (left <= node.length) return { node, offset: left };
    left -= node.length;
    node = walker.nextNode() as Text | null;
  }
  return null;
}

/** Selects the characters from `start` to `end` of the box (a caret when they are equal). */
function placeRange(el: HTMLElement, start: number, end: number): void {
  const from = pointAt(el, start);
  const to = start === end ? from : pointAt(el, end);
  if (!from || !to) return placeCaretAtEnd(el);
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
