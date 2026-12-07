import { t } from './i18n';
import type { ParagraphFormat } from './editor';
import { TWIPS_PER_CM } from './page-setup';
import type { TabStop } from './styles';
import { IndentMarker } from './ruler.enum';
import {
  dragIndents,
  dragMargin,
  Indents,
  MarginSide,
  PageMargins,
  RULER_STEP,
  rulerTicks,
  snapTwips,
  TWIPS_PER_PX,
  withTab,
} from './ruler-math';

export { IndentMarker };

/** A tab dragged this far above or below the ruler is removed when it is let go. */
const TAKE_OFF_PX = 24;

/** The caret paragraph and its column, as the ruler draws them. Lengths in page pixels unless said. */
export interface RulerFrame {
  /** Client x of the page's left edge. */
  pageLeft: number;
  pageWidth: number;
  scale: number;
  /** The column or table cell the paragraph fills. */
  boxX: number;
  boxW: number;
  rtl: boolean;
  /** Twips. */
  start: number;
  end: number;
  /** Positive: first-line indent; negative: hanging. */
  firstLine: number;
  /** Twips from the start edge of the box. */
  tabs: TabStop[];
  /** Twips. */
  defaultTab: number;
  editable: boolean;
  /** The section's page margins; absent when they cannot be set from the ruler. */
  margins?: PageMargins;
}

/** The frame and the left edge of the ruler strip, both read in one go. */
export interface RulerMeasure {
  f: RulerFrame | null;
  stripLeft: number;
}

export interface RulerHost {
  frame(): RulerFrame | null;
  setIndents(f: Partial<ParagraphFormat>): void;
  setTabs(stops: TabStop[]): void;
  /** Sets a page margin in twips. Calls sharing a group name are one undo step; null is a step of its own. */
  setMargin(side: MarginSide, twips: number, group: string | null): void;
  /** Shows the dashed drag guide at a page x, or hides it. */
  guide(pageX: number | null): void;
}

/** Word's ruler glyph name for a tab alignment. */
function tabKind(val: string): 'start' | 'center' | 'end' | 'decimal' | 'bar' {
  if (val === 'center' || val === 'decimal' || val === 'bar') return val;
  return val === 'right' || val === 'end' ? 'end' : 'start';
}

const TAB_LABEL = {
  start: 'WORD_EDITOR_RULER_TAB_START',
  center: 'WORD_EDITOR_RULER_TAB_CENTER',
  end: 'WORD_EDITOR_RULER_TAB_END',
  decimal: 'WORD_EDITOR_RULER_TAB_DECIMAL',
  bar: 'WORD_EDITOR_RULER_TAB_BAR',
} as const;

const MARGIN_LABEL: Record<MarginSide, string> = {
  left: 'WORD_EDITOR_RULER_MARGIN_LEFT',
  right: 'WORD_EDITOR_RULER_MARGIN_RIGHT',
};

let marginDrags = 0;

const MARKER_LABEL: Record<IndentMarker, string> = {
  first: 'WORD_EDITOR_RULER_FIRST_LINE',
  hanging: 'WORD_EDITOR_RULER_HANGING',
  start: 'WORD_EDITOR_RULER_START',
  end: 'WORD_EDITOR_RULER_END',
};

function el(className: string, parent?: HTMLElement): HTMLElement {
  const e = document.createElement('div');
  e.className = className;
  parent?.appendChild(e);
  return e;
}

const cm = (twips: number) => Math.round((twips / TWIPS_PER_CM) * 100) / 100;

/** Everything the ruler draws from, as one string to compare with the last drawing. */
function rulerKey(f: RulerFrame, offset: number): string {
  let tabs = '';
  for (const s of f.tabs) tabs += `${s.val}:${s.pos}:${s.leader},`;
  const margins = f.margins ? `${f.margins.left}:${f.margins.right}` : '';
  return `${f.pageLeft}|${f.pageWidth}|${f.scale}|${f.boxX}|${f.boxW}|${f.rtl}|${f.start}|${f.end}|${f.firstLine}|${f.defaultTab}|${f.editable}|${offset}|${margins}|${tabs}`;
}

interface Drag {
  pointer: number;
  marker: IndentMarker | null;
  margin: MarginSide | null;
  /** Names the drag's undo step. */
  group: string;
  /** Index into the frame's tabs, -1 for a new tab. */
  tab: number;
  /** The dragged value in twips (from the start edge; from the end edge for the end marker). */
  at: number;
  moved: boolean;
  off: boolean;
  frame: RulerFrame;
  barTop: number;
  barBottom: number;
  /** The tab element being dragged. */
  el?: HTMLElement | null;
}

/**
 * Word's horizontal ruler for the paragraph at the caret: the column's margins, quarter-centimetre
 * marks, the indent markers and the tab stops. Dragging a marker writes one undo step when it is
 * let go; a click on the marks adds a start tab, and a tab dragged off the ruler is removed. Right
 * to left paragraphs read from the right edge. The strip sticks to the top of the scrolling pages.
 */
export class Ruler {
  readonly el: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly text: HTMLElement;
  private readonly scale: HTMLElement;
  private readonly defaults: HTMLElement;
  private readonly tabsEl: HTMLElement;
  private readonly markers: Record<IndentMarker, HTMLElement>;
  private readonly margins: Record<MarginSide, HTMLElement>;
  private frame: RulerFrame | null = null;
  private key = '';
  private ticksKey = '';
  private drag: Drag | null = null;
  /** The margins a margin drag has written so far. */
  private liveMargins: PageMargins | null = null;
  private shown = false;

  constructor(private readonly host: RulerHost) {
    this.el = el('dx-ruler');
    this.el.hidden = true;
    this.el.dataset['testid'] = 'ruler';
    this.bar = el('dx-ruler-bar', this.el);
    this.bar.setAttribute('role', 'group');
    this.bar.setAttribute('aria-label', t('WORD_EDITOR_RULER'));
    this.bar.title = t('WORD_EDITOR_RULER_HINT');
    this.text = el('dx-ruler-text', this.bar);
    this.scale = el('dx-ruler-scale', this.bar);
    this.defaults = el('dx-ruler-defaults', this.bar);
    this.tabsEl = el('dx-ruler-tabs', this.bar);
    const marker = (m: IndentMarker) => {
      const e = el(`dx-ruler-marker dx-ruler-${m}`, this.bar);
      e.dataset['marker'] = m;
      e.dataset['testid'] = `ruler-${m}`;
      e.tabIndex = 0;
      e.setAttribute('role', 'slider');
      e.setAttribute('aria-label', t(MARKER_LABEL[m]));
      e.title = t(MARKER_LABEL[m]);
      return e;
    };
    this.markers = {
      first: marker(IndentMarker.First),
      hanging: marker(IndentMarker.Hanging),
      start: marker(IndentMarker.Start),
      end: marker(IndentMarker.End),
    };
    const margin = (side: MarginSide) => {
      const e = el(`dx-ruler-margin dx-ruler-margin-${side}`, this.bar);
      e.dataset['margin'] = side;
      e.dataset['testid'] = `ruler-margin-${side}`;
      e.tabIndex = 0;
      e.setAttribute('role', 'slider');
      e.setAttribute('aria-label', t(MARGIN_LABEL[side]));
      e.title = t(MARGIN_LABEL[side]);
      return e;
    };
    this.margins = { left: margin('left'), right: margin('right') };
    this.bar.addEventListener('pointerdown', e => this.onDown(e));
    this.bar.addEventListener('pointermove', e => this.onMove(e));
    this.bar.addEventListener('pointerup', e => this.onUp(e, false));
    this.bar.addEventListener('pointercancel', e => this.onUp(e, true));
    this.bar.addEventListener('lostpointercapture', e => this.onUp(e, true));
    this.bar.addEventListener('keydown', e => this.onKey(e));
  }

  show(on: boolean) {
    this.shown = on;
    this.el.hidden = !on;
    this.key = '';
    if (on) this.update();
  }

  /** Redraws for the caret paragraph; cheap when nothing it shows has changed. */
  update() {
    this.apply(this.read());
  }

  /** What the ruler shows for the caret paragraph, read from the page; nothing is written. */
  read(): RulerMeasure | null {
    if (!this.shown || this.drag) return null;
    const f = this.host.frame();
    return { f, stripLeft: f ? this.el.getBoundingClientRect().left : 0 };
  }

  /** Draws a measure taken earlier, so a caller can read first and write after. */
  apply(m: RulerMeasure | null) {
    if (!m) return;
    const { f, stripLeft } = m;
    this.frame = f;
    this.bar.hidden = !f;
    if (!f) return;
    const key = rulerKey(f, Math.round((f.pageLeft - stripLeft) * 10));
    if (key === this.key) return;
    this.key = key;
    const s = f.scale;
    this.bar.style.left = `${f.pageLeft - stripLeft}px`;
    this.bar.style.width = `${f.pageWidth * s}px`;
    this.bar.classList.toggle('dx-ruler-rtl', f.rtl);
    this.bar.classList.toggle('dx-ruler-locked', !f.editable);
    this.text.style.left = `${f.boxX * s}px`;
    this.text.style.width = `${f.boxW * s}px`;
    const origin = f.rtl ? f.boxX + f.boxW : f.boxX;
    const ticksKey = `${origin}|${f.pageWidth}|${s}`;
    if (ticksKey !== this.ticksKey) {
      this.ticksKey = ticksKey;
      this.scale.replaceChildren(
        ...rulerTicks(origin, f.pageWidth).map(k => {
          const e = el(
            k.label !== null
              ? 'dx-ruler-num'
              : k.half
                ? 'dx-ruler-tick dx-ruler-half'
                : 'dx-ruler-tick'
          );
          e.style.left = `${k.x * s}px`;
          if (k.label !== null) e.textContent = String(k.label);
          return e;
        })
      );
    }
    this.placeMarkers(f, { start: f.start, end: f.end, firstLine: f.firstLine });
    this.placeMargins(f, f.margins ?? null);
    this.drawTabs(f, f.tabs);
  }

  /** The margin handles sit on the page's left and right margin edges, whatever the paragraph's direction. */
  private placeMargins(f: RulerFrame, m: PageMargins | null) {
    for (const side of ['left', 'right'] as const) {
      const e = this.margins[side];
      e.hidden = !m;
      if (!m) continue;
      const x = side === 'left' ? m.left / TWIPS_PER_PX : f.pageWidth - m.right / TWIPS_PER_PX;
      e.style.left = `${x * f.scale}px`;
      e.setAttribute('aria-valuenow', String(cm(m[side])));
      e.setAttribute('aria-valuetext', t('WORD_EDITOR_RULER_VALUE', { n: cm(m[side]) }));
      e.setAttribute('aria-valuemin', '0');
      e.setAttribute('aria-valuemax', String(cm(m.width - (side === 'left' ? m.right : m.left))));
      e.setAttribute('aria-disabled', String(!f.editable));
    }
  }

  /** A margin value in twips for a pointer at `clientX`: its distance from the margin's own page edge. */
  private marginAt(f: RulerFrame, side: MarginSide, clientX: number): number {
    const x = ((clientX - f.pageLeft) / f.scale) * TWIPS_PER_PX;
    return side === 'left' ? x : f.pageWidth * TWIPS_PER_PX - x;
  }

  /** Page x of a length measured from the box's start edge. */
  private fromStart(f: RulerFrame, twips: number): number {
    return f.rtl ? f.boxX + f.boxW - twips / TWIPS_PER_PX : f.boxX + twips / TWIPS_PER_PX;
  }

  private fromEnd(f: RulerFrame, twips: number): number {
    return f.rtl ? f.boxX + twips / TWIPS_PER_PX : f.boxX + f.boxW - twips / TWIPS_PER_PX;
  }

  private placeMarkers(f: RulerFrame, ind: Indents) {
    const put = (m: IndentMarker, x: number, value: number) => {
      const e = this.markers[m];
      e.style.left = `${x * f.scale}px`;
      e.setAttribute('aria-valuenow', String(cm(value)));
      e.setAttribute('aria-valuetext', t('WORD_EDITOR_RULER_VALUE', { n: cm(value) }));
      e.setAttribute('aria-valuemin', '0');
      e.setAttribute('aria-valuemax', String(cm(f.boxW * TWIPS_PER_PX)));
      e.setAttribute('aria-disabled', String(!f.editable));
    };
    put(
      IndentMarker.First,
      this.fromStart(f, ind.start + ind.firstLine),
      ind.start + ind.firstLine
    );
    put(IndentMarker.Hanging, this.fromStart(f, ind.start), ind.start);
    put(IndentMarker.Start, this.fromStart(f, ind.start), ind.start);
    put(IndentMarker.End, this.fromEnd(f, ind.end), ind.end);
  }

  private tabEl(f: RulerFrame, stop: TabStop, i: number): HTMLElement {
    const kind = tabKind(stop.val);
    const e = el(`dx-ruler-tab dx-ruler-tab-${kind}`);
    e.dataset['tab'] = String(i);
    e.dataset['testid'] = 'ruler-tab';
    e.tabIndex = 0;
    e.setAttribute('role', 'slider');
    e.setAttribute('aria-label', t(TAB_LABEL[kind]));
    e.title = t(TAB_LABEL[kind]);
    this.placeTab(f, e, stop.pos);
    return e;
  }

  private placeTab(f: RulerFrame, e: HTMLElement, pos: number) {
    e.style.left = `${this.fromStart(f, pos) * f.scale}px`;
    e.setAttribute('aria-valuenow', String(cm(pos)));
    e.setAttribute('aria-valuetext', t('WORD_EDITOR_RULER_VALUE', { n: cm(pos) }));
  }

  private drawTabs(f: RulerFrame, tabs: TabStop[]) {
    this.tabsEl.replaceChildren(...tabs.map((stop, i) => this.tabEl(f, stop, i)));
    // Word's default stops show after the last stop of the paragraph's own.
    const last = Math.max(0, ...tabs.map(s => s.pos));
    const marks: HTMLElement[] = [];
    if (f.defaultTab > 0) {
      for (
        let pos = (Math.floor(last / f.defaultTab) + 1) * f.defaultTab;
        pos < f.boxW * TWIPS_PER_PX;
        pos += f.defaultTab
      ) {
        const e = el('dx-ruler-default');
        e.style.left = `${this.fromStart(f, pos) * f.scale}px`;
        marks.push(e);
      }
    }
    this.defaults.replaceChildren(...marks);
  }

  /** The pointer's distance in twips from the box's start edge, or from its end edge. */
  private measure(f: RulerFrame, clientX: number, fromEnd: boolean): number {
    const x = (clientX - f.pageLeft) / f.scale;
    const startEdge = f.rtl ? f.boxX + f.boxW : f.boxX;
    const endEdge = f.rtl ? f.boxX : f.boxX + f.boxW;
    const d = fromEnd ? (f.rtl ? x - endEdge : endEdge - x) : f.rtl ? startEdge - x : x - startEdge;
    return d * TWIPS_PER_PX;
  }

  private onDown(e: PointerEvent) {
    const f = this.frame;
    if (!f || !f.editable || e.button !== 0) return;
    const target = e.target as HTMLElement;
    const marker = (target.dataset['marker'] as IndentMarker | undefined) ?? null;
    const tab = target.dataset['tab'] !== undefined ? +target.dataset['tab'] : -1;
    const margin = f.margins ? ((target.dataset['margin'] as MarginSide | undefined) ?? null) : null;
    if (!marker && tab < 0 && !margin) {
      // A click on the marks of the text area adds a tab; the margins take none.
      const at = this.measure(f, e.clientX, false);
      if (at <= 0 || at >= f.boxW * TWIPS_PER_PX) return;
    }
    e.preventDefault();
    const r = this.bar.getBoundingClientRect();
    this.drag = {
      pointer: e.pointerId,
      marker,
      margin,
      group: `ruler-margin-${++marginDrags}`,
      tab,
      at: 0,
      moved: false,
      off: false,
      frame: f,
      barTop: r.top,
      barBottom: r.bottom,
    };
    this.bar.setPointerCapture?.(e.pointerId);
    this.onMove(e);
    if (marker || tab >= 0 || margin) this.drag.moved = false;
  }

  private onMove(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const f = d.frame;
    if (d.margin) {
      const now = this.liveMargins ?? f.margins!;
      const next = dragMargin(d.margin, snapTwips(this.marginAt(f, d.margin, e.clientX), e.altKey), now);
      if (next !== null) {
        d.moved = true;
        this.liveMargins = { ...now, [d.margin]: next };
        this.host.setMargin(d.margin, next, d.group);
        this.placeMargins(f, this.liveMargins);
      }
      const cur = (this.liveMargins ?? f.margins!)[d.margin];
      this.host.guide(d.margin === 'left' ? cur / TWIPS_PER_PX : f.pageWidth - cur / TWIPS_PER_PX);
      return;
    }
    const at = snapTwips(this.measure(f, e.clientX, d.marker === IndentMarker.End), e.altKey);
    if (at !== d.at) d.moved = true;
    d.at = at;
    if (d.marker) {
      const change = dragIndents(d.marker, at, f, f.boxW * TWIPS_PER_PX) ?? {};
      const ind = {
        start: change.start ?? f.start,
        end: change.end ?? f.end,
        firstLine: change.firstLine ?? f.firstLine,
      };
      this.placeMarkers(f, ind);
      const shown =
        d.marker === IndentMarker.End
          ? this.fromEnd(f, ind.end)
          : d.marker === IndentMarker.First
            ? this.fromStart(f, ind.start + ind.firstLine)
            : this.fromStart(f, ind.start);
      this.host.guide(shown);
      return;
    }
    d.off = e.clientY < d.barTop - TAKE_OFF_PX || e.clientY > d.barBottom + TAKE_OFF_PX;
    const pos = Math.max(0, Math.min(at, f.boxW * TWIPS_PER_PX));
    // The grabbed element moves in place: replacing it mid-drag would lose the pointer's target.
    if (!d.el) {
      d.el = d.tab >= 0 ? this.tabsEl.querySelector<HTMLElement>(`[data-tab="${d.tab}"]`) : null;
      d.el ??= this.tabsEl.appendChild(this.tabEl(f, { pos, val: 'left', leader: 'none' }, -1));
    }
    this.placeTab(f, d.el, pos);
    d.el.classList.toggle('dx-ruler-off', d.off);
    this.host.guide(d.off ? null : this.fromStart(f, pos));
  }

  private onUp(e: PointerEvent, cancel: boolean) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    this.drag = null;
    this.host.guide(null);
    const f = d.frame;
    this.key = '';
    const live = this.liveMargins;
    this.liveMargins = null;
    if (d.margin) {
      if (cancel && live && d.moved) this.host.setMargin(d.margin, f.margins![d.margin], d.group);
      this.update();
      return;
    }
    if (!cancel) {
      if (d.marker) {
        const change = d.moved ? dragIndents(d.marker, d.at, f, f.boxW * TWIPS_PER_PX) : null;
        if (change) return this.host.setIndents(change);
      } else if (d.off) {
        if (d.tab >= 0) return this.host.setTabs(f.tabs.filter((_, i) => i !== d.tab));
      } else {
        const pos = Math.max(0, Math.min(d.at, f.boxW * TWIPS_PER_PX));
        if (d.tab < 0)
          return this.host.setTabs(withTab(f.tabs, { pos, val: 'left', leader: 'none' }));
        if (d.moved && pos !== f.tabs[d.tab].pos) {
          return this.host.setTabs(
            withTab(
              f.tabs.filter((_, i) => i !== d.tab),
              { ...f.tabs[d.tab], pos }
            )
          );
        }
      }
    }
    this.update();
  }

  /** Arrows move the focused marker or tab a quarter centimetre (Alt: a millimetre); Delete removes a tab. */
  private onKey(e: KeyboardEvent) {
    const f = this.frame;
    const target = e.target as HTMLElement;
    if (!f || !f.editable) return;
    const marker = target.dataset['marker'] as IndentMarker | undefined;
    const tab = target.dataset['tab'] !== undefined ? +target.dataset['tab'] : -1;
    const margin = f.margins ? ((target.dataset['margin'] as MarginSide | undefined) ?? null) : null;
    if (margin) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const step = e.altKey ? TWIPS_PER_CM / 10 : RULER_STEP;
      // Arrows move the edge on screen; the left margin grows to the right, the right margin to the left.
      const rightward = e.key === 'ArrowRight';
      const delta = (margin === 'left') === rightward ? step : -step;
      const next = dragMargin(margin, snapTwips(f.margins![margin] + delta, e.altKey), f.margins!);
      if (next !== null) this.host.setMargin(margin, next, null);
      this.restoreFocus(`[data-margin="${margin}"]`);
      return;
    }
    if (!marker && tab < 0) return;
    if (tab >= 0 && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      this.host.setTabs(f.tabs.filter((_, i) => i !== tab));
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.altKey ? TWIPS_PER_CM / 10 : RULER_STEP;
    // Arrows move on screen; the value grows away from its own edge.
    const rightward = e.key === 'ArrowRight';
    const grows = marker === IndentMarker.End ? rightward === f.rtl : rightward !== f.rtl;
    const delta = grows ? step : -step;
    if (marker) {
      const now =
        marker === IndentMarker.End
          ? f.end
          : marker === IndentMarker.First
            ? f.start + f.firstLine
            : f.start;
      const change = dragIndents(
        marker,
        snapTwips(now + delta, e.altKey),
        f,
        f.boxW * TWIPS_PER_PX
      );
      if (change) this.host.setIndents(change);
    } else {
      const pos = Math.max(
        0,
        Math.min(snapTwips(f.tabs[tab].pos + delta, e.altKey), f.boxW * TWIPS_PER_PX)
      );
      if (pos !== f.tabs[tab].pos)
        this.host.setTabs(
          withTab(
            f.tabs.filter((_, i) => i !== tab),
            { ...f.tabs[tab], pos }
          )
        );
    }
    this.restoreFocus(marker ? `[data-marker="${marker}"]` : null);
  }

  private restoreFocus(selector: string | null) {
    if (!selector) return;
    const e = this.bar.querySelector<HTMLElement>(selector);
    if (e && document.activeElement !== e) e.focus({ preventScroll: true });
  }
}
