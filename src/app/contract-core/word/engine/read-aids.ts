import { Cancel, scheduleAfter, scheduleFrame } from '../core/utils/schedule.util';
import { syllableMarks } from './syllables';

/** Read mode's aids drawn over the text: line focus, a page colour and syllable marks. */
export interface ReadAidOptions {
  /** Lines the line focus leaves bright; 0 is off. */
  focus: number;
  /** 'none', 'sepia' or 'inverse'. */
  color: string;
  syllables: boolean;
}

interface Row {
  el: HTMLElement;
  top: number;
  bottom: number;
}

/** How long a turned screen takes to settle before the line focus picks its first line, in milliseconds. */
const TURN_SETTLE_MS = 380;

function make(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

const middleOf = (r: { top: number; bottom: number }) => (r.top + r.bottom) / 2;

/**
 * Draws read mode's aids over a reading view. Nothing here touches the document: the page colour is
 * an attribute on the page area, the line focus is two shades above and below the lines being read,
 * and the syllable marks are dots laid over each page.
 */
export class ReadAids {
  private options: ReadAidOptions = { focus: 0, color: 'none', syllables: false };
  private readonly above = make('i', 'dx-read-shade');
  private readonly below = make('i', 'dx-read-shade');
  private anchor: HTMLElement | null = null;
  /** After a screen turns: take the first line (1) or the last (-1) of the new screen. */
  private edge: 1 | -1 | 0 = 0;
  private frame: Cancel | null = null;
  private timer: Cancel | null = null;
  private readonly onPress = (e: Event) => this.press(e);

  constructor(
    private readonly host: HTMLElement,
    private readonly pagesEl: HTMLElement,
    private readonly turn: (dir: 1 | -1) => void
  ) {
    host.addEventListener('pointerdown', this.onPress);
  }

  /** The line the focus is on. */
  get focusedLine(): HTMLElement | null {
    return this.anchor;
  }

  set(options: ReadAidOptions): void {
    this.options = { ...options };
    if (options.color === 'none') delete this.host.dataset['readColor'];
    else this.host.dataset['readColor'] = options.color;
    if (!options.focus) {
      this.above.remove();
      this.below.remove();
      this.anchor = null;
    }
    this.draw(true);
  }

  /** Draws again on the next frame, after a scroll or a new layout; `force` rebuilds the syllable marks. */
  refresh(force = false): void {
    if (force) this.clearMarks();
    if (typeof requestAnimationFrame !== 'function') return this.draw(false);
    if (this.frame) return;
    this.frame = scheduleFrame(() => {
      this.frame = null;
      this.draw(false);
    });
  }

  /** Arrow Up and Down move the line focus a line; false when the key is not the line focus's. */
  key(key: string): boolean {
    if (!this.options.focus || (key !== 'ArrowDown' && key !== 'ArrowUp')) return false;
    const dir = key === 'ArrowDown' ? 1 : -1;
    const rows = this.rows();
    const next = rows[this.indexOf(rows) + dir];
    if (!next) {
      this.edge = dir;
      this.anchor = null;
      this.turn(dir);
      this.timer?.();
      this.timer = scheduleAfter(() => this.draw(false), TURN_SETTLE_MS);
      return true;
    }
    this.anchor = next.el;
    if (this.host.dataset['reading'] !== 'paged') {
      const area = this.host.getBoundingClientRect();
      this.host.scrollTop += middleOf(next) - middleOf(area);
    }
    this.draw(false);
    return true;
  }

  dispose(): void {
    this.host.removeEventListener('pointerdown', this.onPress);
    this.frame?.();
    this.timer?.();
    this.above.remove();
    this.below.remove();
    this.clearMarks();
    delete this.host.dataset['readColor'];
  }

  private press(e: Event): void {
    if (!this.options.focus) return;
    const line = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('.dx-line');
    if (!line) return;
    this.anchor = line;
    this.draw(false);
  }

  private draw(force: boolean): void {
    if (force) this.clearMarks();
    if (this.options.syllables) this.drawMarks();
    if (this.options.focus) this.drawFocus();
  }

  /** The pages that show in the page area now. */
  private pagesInView(): HTMLElement[] {
    const area = this.host.getBoundingClientRect();
    const out: HTMLElement[] = [];
    for (const holder of Array.from(this.pagesEl.children) as HTMLElement[]) {
      const r = holder.getBoundingClientRect();
      if (r.bottom < area.top || r.top > area.bottom) continue;
      const page = holder.querySelector<HTMLElement>('.dx-page');
      if (page) out.push(page);
    }
    return out;
  }

  /** The lines in view, top to bottom; lines side by side (table cells) count as one row. */
  private rows(): Row[] {
    const area = this.host.getBoundingClientRect();
    const all: Row[] = [];
    for (const page of this.pagesInView())
      for (const el of Array.from(page.querySelectorAll<HTMLElement>('.dx-line'))) {
        const r = el.getBoundingClientRect();
        if (area.height && (r.bottom <= area.top || r.top >= area.bottom)) continue;
        all.push({ el, top: r.top, bottom: r.bottom });
      }
    all.sort((a, b) => a.top - b.top);
    const out: Row[] = [];
    for (const r of all) {
      const last = out[out.length - 1];
      if (last && r.bottom > r.top && r.top < last.bottom - 2) {
        last.bottom = Math.max(last.bottom, r.bottom);
        if (r.el === this.anchor) last.el = r.el;
      } else out.push({ ...r });
    }
    return out;
  }

  private indexOf(rows: Row[]): number {
    const at = rows.findIndex(r => r.el === this.anchor);
    if (at >= 0) return at;
    if (this.edge) return this.edge > 0 ? 0 : rows.length - 1;
    const middle = middleOf(this.host.getBoundingClientRect());
    let best = 0;
    for (let i = 1; i < rows.length; i++)
      if (Math.abs(middleOf(rows[i]) - middle) < Math.abs(middleOf(rows[best]) - middle)) best = i;
    return best;
  }

  private drawFocus(): void {
    if (!this.above.isConnected) this.host.append(this.above, this.below);
    const rows = this.rows();
    if (!rows.length) return;
    const at = this.indexOf(rows);
    this.anchor = rows[at].el;
    this.edge = 0;
    const half = (this.options.focus - 1) / 2;
    const first = rows[Math.max(0, at - half)];
    const last = rows[Math.min(rows.length - 1, at + half)];
    const area = this.host.getBoundingClientRect();
    const top = Math.max(area.top, first.top - 3);
    const bottom = Math.min(area.bottom, last.bottom + 3);
    const across = `left:${area.left}px;width:${area.width}px`;
    this.above.style.cssText = `top:${area.top}px;height:${Math.max(0, top - area.top)}px;${across}`;
    this.below.style.cssText = `top:${bottom}px;height:${Math.max(0, area.bottom - bottom)}px;${across}`;
  }

  private clearMarks(): void {
    this.pagesEl.querySelectorAll('.dx-syl-layer').forEach(l => l.remove());
  }

  /** Lays the syllable dots over the pages in view that have none yet. */
  private drawMarks(): void {
    for (const page of this.pagesInView()) {
      const lines = page.querySelectorAll<HTMLElement>('.dx-line');
      const key = `${lines.length}:${lines[0]?.textContent?.slice(0, 24) ?? ''}`;
      const old = Array.from(page.children).find(c => c.classList.contains('dx-syl-layer')) as
        | HTMLElement
        | undefined;
      if (old?.dataset['key'] === key) continue;
      old?.remove();
      if (!lines.length) continue;
      const layer = make('div', 'dx-syl-layer');
      layer.dataset['key'] = key;
      layer.setAttribute('aria-hidden', 'true');
      const box = page.getBoundingClientRect();
      const scale = page.offsetWidth && box.width ? box.width / page.offsetWidth : 1;
      lines.forEach(line => this.markLine(line, layer, box, scale));
      page.appendChild(layer);
    }
  }

  private markLine(line: HTMLElement, layer: HTMLElement, box: DOMRect, scale: number): void {
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const at of syllableMarks(node.nodeValue ?? '')) {
        range.setStart(node, at);
        range.setEnd(node, at);
        const r =
          typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
        if (!r) continue;
        const dot = make('i', 'dx-syl');
        dot.style.left = `${(r.left - box.left) / scale}px`;
        dot.style.top = `${(r.top - box.top + r.height / 2) / scale}px`;
        layer.appendChild(dot);
      }
    }
  }
}
