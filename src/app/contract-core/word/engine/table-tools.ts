/**
 * The tools a table shows under the pointer, as word processors offer them, so a table can be taken
 * hold of as one thing: a move handle outside its top starting corner that selects the whole table
 * when clicked and moves it when dragged, a delete button beside it, an arrow beside the row and
 * above the column under the pointer that selects it, a plus mark at that row's and column's far
 * edge that adds a row or a column after it, and a square at the bottom end corner that resizes it.
 */
import { Cancel, scheduleFrame } from '../core/utils/schedule.util';
import { Editor } from './editor';
import { Pos, Table } from './model';
import { TWIPS_PER_PX } from './ruler-math';
import { keepsTools } from './table-tools-reach';

export interface TableToolsHost {
  readonly editor: Editor;
  readonly pages: HTMLElement;
  scale(): number;
  editable(): boolean;
  /** The text position nearest a screen point, where a table dragged by its move handle lands. */
  hit?(x: number, y: number): Pos | null;
  /** Puts a table on the clipboard whole, and with `cut` takes it out of the document. */
  copyTable?(id: number, cut: boolean): void;
  /** The table held on the clipboard, which Paste table puts after the table. */
  heldTable?(): Table | null;
  focus(): void;
  texts(): TableToolTexts;
  /** A row, a column or the whole table was chosen with the tools. */
  picked(): void;
}

export interface TableToolTexts {
  select: string;
  remove: string;
  selectRow: string;
  selectColumn: string;
  addRow: string;
  addColumn: string;
  resize?: string;
  move?: string;
  copy?: string;
  cut?: string;
  paste?: string;
  duplicate?: string;
}

/** A row or a column of a table on a page: its index in the table and where it starts and ends, in layer pixels. */
export interface Band {
  index: number;
  from: number;
  to: number;
}

export interface TableBox {
  id: number;
  layer: HTMLElement;
  left: number;
  top: number;
  right: number;
  bottom: number;
  bidi: boolean;
  rows: Band[];
  columns: Band[];
}

/** Room around a table, in screen pixels, in which the pointer still counts as on it: the tools sit there. */
const REACH = 46;
/** Width, in screen pixels, the row arrow and the plus mark under it take outside the table. */
const ROW_TOOLS_ROOM = 20;
/** Width, in screen pixels, the move handle takes outside the table's corner. */
const MOVE_ROOM = 28;
/** Travel, in screen pixels, under which the resize handle leaves that side of the table as it is. */
const RESIZE_DEAD = 3;
/** Distance, in screen pixels, the pointer travels on the select button before a press becomes a move. */
const DRAG_START = 4;
/** Distance, in screen pixels, a move must travel up or down before the table moves to other text. */
const DRAG_AWAY = 12;
/** Narrowest a column and lowest a row become under the resize handle, in layer pixels. */
const MIN_COLUMN_PX = 16;
const MIN_ROW_PX = 8;

/** The tables of a page, each as the box, rows and columns its border grips mark, in the page layer's own pixels. */
export function tableBoxes(page: HTMLElement): TableBox[] {
  const found = new Map<string, { box: TableBox; rowEnds: Map<number, number>; columnEdges: Map<number, number> }>();
  for (const grip of Array.from(page.querySelectorAll<HTMLElement>('.dx-grip'))) {
    const layer = grip.parentElement;
    if (!layer) continue;
    const key = grip.dataset['table']!;
    const index = +grip.dataset['index']!;
    const left = parseFloat(grip.style.left);
    const top = parseFloat(grip.style.top);
    const column = grip.dataset['axis'] === 'col';
    let entry = found.get(key);
    if (!entry) {
      const box: TableBox = {
        id: +key,
        layer,
        left: Infinity,
        top: Infinity,
        right: -Infinity,
        bottom: -Infinity,
        bidi: grip.dataset['bidi'] === '1',
        rows: [],
        columns: [],
      };
      found.set(key, (entry = { box, rowEnds: new Map(), columnEdges: new Map() }));
    }
    const { box } = entry;
    if (column) {
      box.top = Math.min(box.top, top);
      box.bottom = Math.max(box.bottom, top + parseFloat(grip.style.height));
      entry.columnEdges.set(index, left);
    } else {
      box.left = Math.min(box.left, left);
      box.right = Math.max(box.right, left + parseFloat(grip.style.width));
      box.bottom = Math.max(box.bottom, top);
      entry.rowEnds.set(index, top);
    }
  }
  const boxes: TableBox[] = [];
  for (const { box, rowEnds, columnEdges } of found.values()) {
    if (!(box.right > box.left && box.bottom > box.top)) continue;
    let from = box.top;
    for (const [index, to] of [...rowEnds].sort((a, b) => a[1] - b[1])) {
      box.rows.push({ index, from, to });
      from = to;
    }
    // A column's grip stands at its far edge in reading order: its right edge, or its left one in a right-to-left table.
    const edges = [...columnEdges].sort((a, b) => a[1] - b[1]);
    if (box.bidi) edges.forEach(([index, x], k) => box.columns.push({ index, from: x, to: edges[k + 1]?.[1] ?? box.right }));
    else edges.forEach(([index, x], k) => box.columns.push({ index, from: edges[k - 1]?.[1] ?? box.left, to: x }));
    boxes.push(box);
  }
  return boxes;
}

const bandAt = (bands: readonly Band[], at: number): Band | null =>
  bands.find(band => at >= band.from && at <= band.to) ?? (bands.length ? (at < bands[0].from ? bands[0] : bands[bands.length - 1]) : null);

export class TableTools {
  private ui: HTMLElement | null = null;
  private shown = '';
  private shownBox: TableBox | null = null;
  private latest: PointerEvent | null = null;
  private frame: Cancel | null = null;
  /** Set while a tool is being dragged: the tools stay put until it is let go. */
  private dragging = false;
  private readonly onMove = (e: PointerEvent) => {
    this.latest = e;
    this.frame ??= scheduleFrame(() => {
      this.frame = null;
      if (this.latest) this.track(this.latest);
    });
  };
  private readonly onLeave = () => this.hide();

  constructor(private readonly host: TableToolsHost) {
    host.pages.addEventListener('pointermove', this.onMove, { passive: true });
    host.pages.addEventListener('pointerleave', this.onLeave);
  }

  dispose() {
    this.host.pages.removeEventListener('pointermove', this.onMove);
    this.host.pages.removeEventListener('pointerleave', this.onLeave);
    this.frame?.();
    this.hide();
  }

  hide() {
    if (this.dragging) return;
    this.ui?.remove();
    this.ui = null;
    this.shown = '';
    this.shownBox = null;
  }

  private track(e: PointerEvent) {
    const target = e.target as HTMLElement | null;
    // A press on a tool moves the pointer a little before the click: the tools must outlive it.
    if (this.dragging || target?.closest('.dx-tbl-ui')) return;
    // A drag (a selection, a border, an object) is not a moment to offer tools.
    if (!this.host.editable() || e.buttons) return this.hide();
    if (this.ui?.isConnected && this.shownBox && keepsTools(this.ui, this.shownBox, this.host.scale(), e)) return;
    const page = target?.closest<HTMLElement>('.dx-page');
    if (!page) return this.hide();
    const scale = this.host.scale();
    const reach = REACH / scale;
    // A table under the pointer wins, the innermost of nested ones first; beside tables, the nearest one.
    let found: { box: TableBox; x: number; y: number; away: number; area: number } | null = null;
    for (const box of tableBoxes(page)) {
      const origin = box.layer.getBoundingClientRect();
      const x = (e.clientX - origin.left) / scale;
      const y = (e.clientY - origin.top) / scale;
      const away = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
      if (away > reach) continue;
      const area = (box.right - box.left) * (box.bottom - box.top);
      // The table whose tools are shown keeps them while the pointer heads out to them, unless it enters another table.
      const shown = this.ui?.dataset['table'] === String(box.id) ? reach : 0;
      const rank = away === 0 ? -2 * reach : away - shown;
      if (!found || rank < found.away || (rank === found.away && area < found.area)) found = { box, x, y, away: rank, area };
    }
    if (!found) return this.hide();
    this.show(found.box, bandAt(found.box.rows, found.y), bandAt(found.box.columns, found.x));
  }

  private show(box: TableBox, row: Band | null, column: Band | null) {
    const key = `${box.id}|${row?.index}|${column?.index}|${box.left}|${box.top}|${!!this.host.heldTable?.()}`;
    if (this.ui?.isConnected && this.ui.parentElement === box.layer && this.shown === key) return;
    this.hide();
    const texts = this.host.texts();
    const ed = this.host.editor;
    const ui = document.createElement('div');
    // The row tools stand outside the side the rows start from. A table that reaches the page edge has
    // no room there: they then stand outside the other side, or just inside the starting edge.
    const room = (ROW_TOOLS_ROOM + 4) / this.host.scale();
    const roomLeft = box.left >= room;
    const roomRight = box.layer.offsetWidth - box.right >= room;
    const outside = box.bidi ? (roomRight ? 'right' : roomLeft ? 'left' : null) : roomLeft ? 'left' : roomRight ? 'right' : null;
    const start = outside ? (outside === 'left' ? box.left : box.right) : box.bidi ? box.right : box.left;
    // Tools spread rightwards from their edge, or leftwards (the stylesheet's default).
    const rightwards = outside ? outside === 'right' : !box.bidi;
    ui.className = `dx-tbl-ui${rightwards ? ' dx-tbl-rtl' : ''}`;
    ui.dataset['table'] = String(box.id);
    // The move handle stands outside the table's top starting corner, as Word's does; without room
    // there it stands just inside it, above the table.
    const corner = box.bidi ? box.right : box.left;
    const cornerRoom = box.bidi ? box.layer.offsetWidth - box.right : box.left;
    const moveInside = cornerRoom < MOVE_ROOM / this.host.scale();
    const move = this.button(
      `dx-tbl-move${box.bidi ? ' dx-tbl-at-right' : ''}${moveInside ? ' dx-tbl-in' : ''}`,
      'table-select',
      texts.move ?? texts.select,
      () => ed.selectWholeTable(box.id) && this.host.picked()
    );
    move.style.left = `${corner}px`;
    move.style.top = `${box.top}px`;
    move.addEventListener('pointerdown', e => this.startMove(e, move, box));
    const bar = document.createElement('div');
    bar.className = `dx-tbl-tools${box.bidi ? ' dx-tbl-at-right' : ''}`;
    bar.dataset['testid'] = 'table-tools';
    bar.style.left = `${corner}px`;
    bar.style.top = `${box.top}px`;
    const held = this.host.heldTable?.() ?? null;
    const paste = this.button('dx-tbl-tool dx-tbl-paste', 'table-paste', texts.paste ?? 'Paste table', () => {
      this.hide();
      if (held) ed.insertTableAfter(box.id, held);
    });
    (paste as HTMLButtonElement).disabled = !held;
    if (this.host.copyTable)
      bar.append(
        this.button('dx-tbl-tool dx-tbl-copy', 'table-copy', texts.copy ?? 'Copy table', () => {
          this.hide();
          this.host.copyTable!(box.id, false);
        }),
        this.button('dx-tbl-tool dx-tbl-cut', 'table-cut', texts.cut ?? 'Cut table', () => {
          this.hide();
          this.host.copyTable!(box.id, true);
        }),
        paste
      );
    bar.append(
      this.button('dx-tbl-tool dx-tbl-duplicate', 'table-duplicate', texts.duplicate ?? 'Duplicate table', () => {
        this.hide();
        ed.insertTableAfter(box.id);
      }),
      this.button('dx-tbl-tool dx-tbl-remove', 'table-remove', texts.remove, () => {
        this.hide();
        ed.removeTableById(box.id);
      })
    );
    ui.append(bar, move);
    if (row) {
      const pick = this.button('dx-tbl-mark dx-tbl-row-pick', 'table-row-select', texts.selectRow, () => ed.selectTableRow(box.id, row.index) && this.host.picked());
      pick.style.left = `${start}px`;
      pick.style.top = `${(row.from + row.to) / 2}px`;
      const add = this.button('dx-tbl-mark dx-tbl-add dx-tbl-row-add', 'table-row-add', texts.addRow, () => {
        this.hide();
        ed.insertTableRowAfter(box.id, row.index);
      });
      add.style.left = `${start}px`;
      add.style.top = `${row.to}px`;
      ui.append(pick, add);
    }
    if (column) {
      const pick = this.button('dx-tbl-mark dx-tbl-col-pick', 'table-column-select', texts.selectColumn, () => ed.selectTableColumn(box.id, column.index) && this.host.picked());
      pick.style.left = `${(column.from + column.to) / 2}px`;
      pick.style.top = `${box.top}px`;
      const add = this.button('dx-tbl-mark dx-tbl-add dx-tbl-col-add', 'table-column-add', texts.addColumn, () => {
        this.hide();
        ed.insertTableColumnAfter(box.id, column.index);
      });
      add.style.left = `${box.bidi ? column.from : column.to}px`;
      add.style.top = `${box.top}px`;
      ui.append(pick, add);
    }
    const size = document.createElement('div');
    size.className = box.bidi ? 'dx-tbl-size dx-tbl-size-left' : 'dx-tbl-size';
    size.dataset['testid'] = 'table-resize';
    size.title = texts.resize ?? 'Resize table';
    size.style.left = `${box.bidi ? box.left : box.right}px`;
    size.style.top = `${box.bottom}px`;
    size.addEventListener('pointerdown', e => this.startResize(e, size, box));
    ui.append(size);
    // A press on the tools must not reach the page, which would move the caret.
    ui.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
    });
    box.layer.appendChild(ui);
    this.ui = ui;
    this.shown = key;
    this.shownBox = box;
  }

  /** A dashed box that shows where a dragged table goes; the returned function places it, in layer pixels. */
  private outline(): (left: number, top: number, width: number, height: number) => void {
    const el = document.createElement('div');
    el.className = 'dx-tbl-outline';
    el.dataset['testid'] = 'table-outline';
    this.ui?.appendChild(el);
    return (left, top, width, height) => {
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
    };
  }

  /**
   * Follows the pointer from a press on a tool until it is let go. `move` gets the travel in layer
   * pixels; `end` gets the last travel and the release, or null when the drag was cancelled.
   */
  private drag(
    e: PointerEvent,
    handle: HTMLElement,
    move: (dx: number, dy: number, ev: PointerEvent) => void,
    end: (dx: number, dy: number, release: PointerEvent | null) => void
  ) {
    if (e.button !== 0) return;
    const scale = this.host.scale();
    const start = { x: e.clientX, y: e.clientY };
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic pointer has no capture to take; the handle still hears its own events.
    }
    const travel = (ev: PointerEvent): [number, number] => [(ev.clientX - start.x) / scale, (ev.clientY - start.y) / scale];
    const onMove = (ev: PointerEvent) => move(...travel(ev), ev);
    const finish = (ev: PointerEvent) => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', finish);
      handle.removeEventListener('pointercancel', finish);
      if (handle.hasPointerCapture?.(ev.pointerId)) handle.releasePointerCapture(ev.pointerId);
      end(...travel(ev), ev.type === 'pointerup' ? ev : null);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
  }

  /** Resizes the table from its bottom end corner: the columns scale with the width, the rows with the height. */
  private startResize(e: PointerEvent, handle: HTMLElement, box: TableBox) {
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    const minWidth = Math.min(width, MIN_COLUMN_PX * Math.max(box.columns.length, 1));
    const minHeight = Math.min(height, MIN_ROW_PX * Math.max(box.rows.length, 1));
    const scale = this.host.scale();
    const settled = (d: number) => (Math.abs(d) * scale < RESIZE_DEAD ? 0 : d);
    const size = (dx: number, dy: number) => ({
      w: Math.max(minWidth, width + settled(box.bidi ? -dx : dx)),
      h: Math.max(minHeight, height + settled(dy)),
    });
    let draw: ReturnType<TableTools['outline']> | null = null;
    this.drag(
      e,
      handle,
      (dx, dy) => {
        this.dragging = true;
        draw ??= this.outline();
        const { w, h } = size(dx, dy);
        draw(box.bidi ? box.right - w : box.left, box.top, w, h);
      },
      (dx, dy, release) => {
        this.dragging = false;
        const { w, h } = size(dx, dy);
        this.hide();
        if (!release || !draw || (w === width && h === height)) return;
        const heights: number[] = [];
        for (const row of box.rows) heights[row.index] = (row.to - row.from) * TWIPS_PER_PX;
        this.host.editor.scaleTable(box.id, w / width, h / height, { width: width * TWIPS_PER_PX, heights });
        this.host.focus();
      }
    );
  }

  /**
   * Moves the table by its move handle: across, it changes the table's indent; let go up or down
   * over text outside the table, the table also moves before or after that paragraph. A press that
   * hardly moves stays a click, which selects the table.
   */
  private startMove(e: PointerEvent, handle: HTMLElement, box: TableBox) {
    const scale = this.host.scale();
    const ed = this.host.editor;
    let draw: ReturnType<TableTools['outline']> | null = null;
    let marker: HTMLElement | null = null;
    const clearMarker = () => {
      marker?.parentElement?.remove();
      marker = null;
    };
    // Where the table goes when let go here: before or after the body paragraph under the pointer.
    const landing = (ev: PointerEvent, dy: number): { pid: number; after: boolean; lines: HTMLElement[] } | null => {
      const origin = box.layer.getBoundingClientRect();
      const y = (ev.clientY - origin.top) / scale;
      if (Math.abs(dy) * scale < DRAG_AWAY || (y >= box.top && y <= box.bottom)) return null;
      const pos = this.host.hit?.(ev.clientX, ev.clientY);
      if (!pos) return null;
      const lines = Array.from(this.host.pages.querySelectorAll<HTMLElement>(`.dx-line[data-p="${pos.pid}"]:not([data-story])`));
      const rects = lines.map(l => l.getBoundingClientRect());
      const after = rects.length ? ev.clientY > (rects[0].top + rects[rects.length - 1].bottom) / 2 : dy > 0;
      return ed.canMoveTable(box.id, pos.pid, after) ? { pid: pos.pid, after, lines } : null;
    };
    const showMarker = (to: { after: boolean; lines: HTMLElement[] } | null) => {
      const line = to && (to.after ? to.lines[to.lines.length - 1] : to.lines[0]);
      const layer = line?.parentElement;
      if (!to || !line || !layer) return clearMarker();
      if (marker?.parentElement?.parentElement !== layer) {
        clearMarker();
        const holder = document.createElement('div');
        holder.className = 'dx-tbl-ui';
        marker = document.createElement('div');
        marker.className = 'dx-tbl-drop';
        marker.dataset['testid'] = 'table-drop';
        holder.appendChild(marker);
        layer.appendChild(holder);
      }
      const at = line.getBoundingClientRect();
      const origin = layer.getBoundingClientRect();
      marker!.style.left = `${box.left}px`;
      marker!.style.width = `${box.right - box.left}px`;
      marker!.style.top = `${((to.after ? at.bottom : at.top) - origin.top) / scale}px`;
    };
    this.drag(
      e,
      handle,
      (dx, dy, ev) => {
        if (!draw && Math.hypot(dx, dy) * scale < DRAG_START) return;
        this.dragging = true;
        draw ??= this.outline();
        draw(box.left + dx, box.top + dy, box.right - box.left, box.bottom - box.top);
        showMarker(landing(ev, dy));
      },
      (dx, dy, release) => {
        clearMarker();
        if (!draw) return;
        handle.addEventListener('click', ev => ev.stopImmediatePropagation(), { capture: true, once: true });
        this.dragging = false;
        this.hide();
        if (!release) return;
        const drawn = (box.bidi ? box.layer.offsetWidth - box.right : box.left) * TWIPS_PER_PX;
        const by = (box.bidi ? -dx : dx) * TWIPS_PER_PX;
        const land = landing(release, dy);
        const to = land ? { pid: land.pid, after: land.after } : undefined;
        if (!(to && ed.moveTable(box.id, { by, drawn, to }))) ed.moveTable(box.id, { by, drawn });
        this.host.focus();
      }
    );
  }

  private button(classes: string, testId: string, label: string, run: () => void): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = classes;
    b.tabIndex = -1;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.dataset['testid'] = testId;
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      run();
      this.host.focus();
    });
    return b;
  }
}
