import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { tourFrame, tourStops } from './tour-place';
import { TourEnd, TourFrame, TourStep, TourStop } from './tour.types';

let nextId = 0;

/**
 * A short guided tour: one card at a time beside the element it explains, with the rest of the
 * page dimmed. Escape skips it, the arrow keys move between steps (following the reading
 * direction), and focus stays in the card until it ends. The page that shows it decides when,
 * and remembers that it was seen.
 */
@Component({
  selector: 'dc-wce-tour',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './tour.component.html',
  styleUrl: './tour.component.scss',
})
export class Tour {
  readonly steps = input.required<readonly TourStep[]>();
  /** Where the targets are looked up; the whole page when not given. */
  readonly root = input<HTMLElement | null>(null);
  readonly closed = output<TourEnd>();

  protected readonly End = TourEnd;
  protected readonly titleId = `wce-tour-title-${nextId}`;
  protected readonly textId = `wce-tour-text-${nextId++}`;
  protected readonly index = signal(0);
  protected readonly stops = signal<TourStop[]>([]);
  protected readonly frame = signal<TourFrame | null>(null);
  protected readonly current = computed(() => this.stops()[this.index()]?.step ?? null);
  protected readonly last = computed(() => this.index() === this.stops().length - 1);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly injector = inject(Injector);
  private returnFocus: HTMLElement | null = null;
  private ended = false;

  private readonly onKey = (e: KeyboardEvent) => this.key(e);
  private readonly onResize = () => this.place();
  private scrollFrame = 0;
  /** Any scroll (the page, a side column) moves the target, so the frame follows it. */
  private readonly onScroll = () => {
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = requestAnimationFrame(() => this.place());
  };

  constructor() {
    afterNextRender(() => this.begin());
    inject(DestroyRef).onDestroy(() => this.release());
  }

  private begin(): void {
    const stops = tourStops(this.root() ?? document, this.steps());
    if (!stops.length) return this.end(TourEnd.Empty);
    const focused = document.activeElement;
    this.returnFocus = focused instanceof HTMLElement && focused !== document.body ? focused : null;
    this.stops.set(stops);
    document.addEventListener('keydown', this.onKey, true);
    window.addEventListener('resize', this.onResize, { passive: true });
    document.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    this.go(0);
  }

  private release(): void {
    document.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('scroll', this.onScroll, { capture: true });
    cancelAnimationFrame(this.scrollFrame);
  }

  protected next(): void {
    if (this.last()) this.end(TourEnd.Done);
    else this.go(this.index() + 1);
  }

  protected back(): void {
    if (this.index() > 0) this.go(this.index() - 1);
  }

  protected end(reason: TourEnd): void {
    if (this.ended) return;
    this.ended = true;
    this.release();
    this.frame.set(null);
    if (this.returnFocus?.isConnected) this.returnFocus.focus();
    this.closed.emit(reason);
  }

  private go(index: number): void {
    this.index.set(index);
    this.stops()[index].element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    this.place();
    afterNextRender(() => this.buttons().at(-1)?.focus(), { injector: this.injector });
  }

  private place(): void {
    const stop = this.stops()[this.index()];
    if (!stop || this.ended) return;
    const r = visibleRect(stop.element);
    this.frame.set(
      tourFrame(
        { top: r.top, left: r.left, width: r.width, height: r.height },
        { width: window.innerWidth, height: window.innerHeight }
      )
    );
  }

  private buttons(): HTMLElement[] {
    return Array.from(this.card()?.nativeElement.querySelectorAll<HTMLElement>('button') ?? []);
  }

  private key(e: KeyboardEvent): void {
    if (e.key === 'Escape') this.end(TourEnd.Skipped);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const card = this.card()?.nativeElement;
      const rtl = !!card && getComputedStyle(card).direction === 'rtl';
      if ((e.key === 'ArrowRight') !== rtl) this.next();
      else this.back();
    } else if (e.key === 'Tab') this.keepFocus(e);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  private keepFocus(e: KeyboardEvent): void {
    const items = this.buttons();
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at + 1) % items.length;
    items[to].focus();
  }
}

/**
 * The part of a tour target that can be seen: cut to every parent that clips it and to the space
 * above a footer bar pinned at the bottom, so the frame never covers the footer's buttons.
 */
function visibleRect(target: Element): DOMRect {
  let { top, left, right, bottom } = target.getBoundingClientRect();
  for (let parent = target.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const clip = parent.getBoundingClientRect();
    top = Math.max(top, clip.top);
    left = Math.max(left, clip.left);
    right = Math.min(right, clip.right);
    bottom = Math.min(bottom, clip.bottom);
  }
  for (const footer of Array.from(
    document.querySelectorAll<HTMLElement>(
      '.footer-fixed, .footer-actions-fixed, .upload-footer-bar'
    )
  )) {
    const rect = footer.getBoundingClientRect();
    if (!rect.height || footer.contains(target) || target.contains(footer)) continue;
    if (rect.top > top && rect.top < bottom) bottom = rect.top;
  }
  return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}
