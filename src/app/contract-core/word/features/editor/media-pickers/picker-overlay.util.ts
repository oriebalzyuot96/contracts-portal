export enum PickerSide {
  Top = 'top',
  Bottom = 'bottom',
}
export interface PickerOverlaySize {
  readonly widthRem: number;
  readonly heightRem: number;
}
const GAP_PX = 8;
const EDGE_PX = 8;
const SHEET_MAX_PX = 559;
const MIN_ROOM_PX = 240;
export class PickerOverlay {
  private panel: HTMLElement | null = null;
  private anchor: HTMLElement | null = null;
  private frame = 0;
  private stopListening: (() => void) | null = null;
  constructor(
    private readonly doc: Document,
    private readonly size: PickerOverlaySize,
  ) {}
  attach(panel: HTMLElement, anchor: HTMLElement, onOutside: () => void): void {
    this.detach();
    this.panel = panel;
    this.anchor = anchor;
    if (panel.parentElement !== this.doc.body) this.doc.body.appendChild(panel);
    this.place();
    this.listen(onOutside);
  }
  detach(): void {
    this.stopListening?.();
    this.stopListening = null;
    const view = this.doc.defaultView;
    if (this.frame && view) view.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.panel = null;
    this.anchor = null;
  }
  /** Detaches and takes the panel out of the body, where the host's own removal cannot reach it. */
  dispose(): void {
    const panel = this.panel;
    this.detach();
    panel?.remove();
  }
  contains(target: EventTarget | null): boolean {
    if (!(target instanceof Node)) return false;
    return !!this.panel?.contains(target) || !!this.anchor?.contains(target);
  }
  focusTrigger(): void {
    this.anchor?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
  }
  place(): void {
    const panel = this.panel;
    const anchor = this.anchor;
    const view = this.doc.defaultView;
    if (!panel || !anchor || !view) return;
    const root = this.doc.documentElement;
    const rem = parseFloat(view.getComputedStyle(root).fontSize) || 16;
    const vv = view.visualViewport;
    const vw = root.clientWidth || view.innerWidth;
    const viewTop = vv?.offsetTop ?? 0;
    const viewBottom = vv ? vv.offsetTop + vv.height : view.innerHeight;
    const r = anchor.getBoundingClientRect();
    const rtl = view.getComputedStyle(anchor).direction === 'rtl';
    const sheet = vw <= SHEET_MAX_PX;
    const width = sheet ? vw - EDGE_PX * 2 : Math.min(this.size.widthRem * rem, vw - EDGE_PX * 2);
    const prefHeight = this.size.heightRem * rem;
    const roomAbove = Math.max(0, r.top - viewTop - GAP_PX - EDGE_PX);
    const roomBelow = Math.max(0, viewBottom - r.bottom - GAP_PX - EDGE_PX);
    const above = roomAbove >= Math.min(prefHeight, MIN_ROOM_PX) || roomAbove >= roomBelow;
    const height = Math.max(0, Math.min(prefHeight, above ? roomAbove : roomBelow));
    const top = above ? r.top - GAP_PX - height : r.bottom + GAP_PX;
    const ideal = sheet ? EDGE_PX : rtl ? r.right - width : r.left;
    const left = Math.min(Math.max(EDGE_PX, ideal), Math.max(EDGE_PX, vw - width - EDGE_PX));
    const originX = Math.min(Math.max(r.left + r.width / 2 - left, 0), width);
    panel.style.top = `${Math.round(top)}px`;
    panel.style.left = `${Math.round(left)}px`;
    panel.style.width = `${Math.round(width)}px`;
    panel.style.height = `${Math.floor(height)}px`;
    panel.style.transformOrigin = `${Math.round(originX)}px ${above ? '100%' : '0'}`;
    panel.dir = rtl ? 'rtl' : 'ltr';
    panel.dataset['side'] = above ? PickerSide.Top : PickerSide.Bottom;
    panel.toggleAttribute('data-sheet', sheet);
  }
  private schedulePlace(): void {
    const view = this.doc.defaultView;
    if (!view || this.frame) return;
    this.frame = view.requestAnimationFrame(() => {
      this.frame = 0;
      this.place();
    });
  }
  private listen(onOutside: () => void): void {
    const view = this.doc.defaultView;
    if (!view) return;
    const vv = view.visualViewport;
    const onPointer = (e: PointerEvent): void => {
      if (!this.contains(e.target)) onOutside();
    };
    const onScroll = (e: Event): void => {
      if (e.target instanceof Node && this.panel?.contains(e.target)) return;
      this.schedulePlace();
    };
    const onResize = (): void => this.schedulePlace();
    this.doc.addEventListener('pointerdown', onPointer, true);
    this.doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
    view.addEventListener('resize', onResize, { passive: true });
    vv?.addEventListener('resize', onResize, { passive: true });
    vv?.addEventListener('scroll', onResize, { passive: true });
    this.stopListening = () => {
      this.doc.removeEventListener('pointerdown', onPointer, true);
      this.doc.removeEventListener('scroll', onScroll, { capture: true });
      view.removeEventListener('resize', onResize);
      vv?.removeEventListener('resize', onResize);
      vv?.removeEventListener('scroll', onResize);
    };
  }
}
export function gridKeyTarget(
  items: readonly HTMLElement[],
  current: HTMLElement,
  key: string,
  rtl: boolean,
): HTMLElement | null {
  const index = items.indexOf(current);
  if (index < 0 || !items.length) return null;
  switch (key) {
    case 'Home':
      return items[0] ?? null;
    case 'End':
      return items[items.length - 1] ?? null;
    case 'ArrowRight':
      return items[index + (rtl ? -1 : 1)] ?? null;
    case 'ArrowLeft':
      return items[index + (rtl ? 1 : -1)] ?? null;
    case 'ArrowDown':
    case 'ArrowUp':
      return verticalNeighbour(items, current, key === 'ArrowDown');
    default:
      return null;
  }
}
function verticalNeighbour(
  items: readonly HTMLElement[],
  current: HTMLElement,
  down: boolean,
): HTMLElement | null {
  const from = current.getBoundingClientRect();
  const cx = from.left + from.width / 2;
  let rowTop: number | null = null;
  let best: HTMLElement | null = null;
  let bestDx = Infinity;
  for (const el of items) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const onNextRow = down ? r.top >= from.bottom - 2 : r.bottom <= from.top + 2;
    if (!onNextRow) continue;
    const closer = rowTop === null || (down ? r.top < rowTop - 2 : r.top > rowTop + 2);
    if (closer) {
      rowTop = r.top;
      best = null;
      bestDx = Infinity;
    }
    if (Math.abs(r.top - (rowTop ?? r.top)) > 2) continue;
    const dx = Math.abs(r.left + r.width / 2 - cx);
    if (dx < bestDx) {
      bestDx = dx;
      best = el;
    }
  }
  return best;
}
