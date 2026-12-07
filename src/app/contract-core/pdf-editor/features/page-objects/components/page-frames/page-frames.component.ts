import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { FrameHandle } from '../../../../enums/page-objects-frame-handle.enum';
import { arrowStep, dragRect, sameRect, screenRect } from '../../frame-geometry.util';
import { FRAME_HANDLES } from '../../../../constants/page-objects.constants';
import type {
  ActiveFrame,
  FrameDrag,
  PageFrame,
  PageRect,
  PlacedFrame,
  ScreenBox,
} from '../../../../types/page-objects.types';

/**
 * Frames over things on the pages (pictures, link areas): click one to pick it; the one being
 * changed gets handles to move and resize it with the pointer, and arrow keys move it a point at
 * a time (ten with Shift). The frames follow the pages as they scroll and zoom.
 */
@Component({
  selector: 'dc-pdf-page-frames',
  imports: [TranslatePipe],
  templateUrl: './page-frames.component.html',
  styleUrl: './page-frames.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageFramesComponent {
  readonly frames = input<readonly PageFrame[]>([]);
  readonly selected = input<string | null>(null);
  readonly active = input<ActiveFrame | null>(null);
  readonly picked = output<string>();
  /** The active frame's new place, once a drag or a key press ends. */
  readonly changed = output<PageRect>();

  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly layout = signal(0);
  private readonly live = signal<PageRect | null>(null);
  private drag: FrameDrag | null = null;
  protected readonly handles = FRAME_HANDLES;
  protected readonly Handle = FrameHandle;

  protected readonly placed = computed<PlacedFrame[]>(() => {
    this.layout();
    this.host.viewRevision();
    return this.frames().flatMap(frame => {
      const box = this.place(frame.page, frame.rect);
      return box ? [{ id: frame.id, label: frame.label, ...box }] : [];
    });
  });

  protected readonly activeBox = computed(() => {
    this.layout();
    this.host.viewRevision();
    const active = this.active();
    if (!active) return null;
    const box = this.place(active.page, this.live() ?? active.rect);
    return box ? { ...box, crop: active.crop } : null;
  });

  protected readonly withinBox = computed(() => {
    this.layout();
    this.host.viewRevision();
    const active = this.active();
    return active?.crop ? this.place(active.page, active.within) : null;
  });

  constructor() {
    const bump = (): void => this.layout.update(n => n + 1);
    const onMove = (event: PointerEvent): void => this.onDragMove(event);
    const onUp = (): void => this.endDrag();
    const scroll = { capture: true, passive: true } as const;
    document.addEventListener('scroll', bump, scroll);
    window.addEventListener('resize', bump);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('scroll', bump, scroll);
      window.removeEventListener('resize', bump);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
    });
  }

  protected startDrag(event: PointerEvent, handle: FrameHandle): void {
    const active = this.active();
    if (!active || event.button !== 0) return;
    const box = this.host.pageElement(active.page)?.getBoundingClientRect();
    const size = this.host.pageSize(active.page);
    if (!box?.width || !size) return;
    event.preventDefault();
    event.stopPropagation();
    this.drag = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      start: this.live() ?? active.rect,
      scale: size.width / box.width,
    };
  }

  protected onKeydown(event: KeyboardEvent): void {
    const active = this.active();
    const step = arrowStep(event.key, event.shiftKey);
    if (!active || !step) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.altKey ? FrameHandle.BottomEnd : FrameHandle.Move;
    this.changed.emit(dragRect(active.rect, handle, step.dx, step.dy, active.within));
  }

  /** Scrolls the pages under the frames, which would otherwise swallow the wheel. */
  protected forwardWheel(event: WheelEvent): void {
    let node = this.host.pageElement(this.host.currentPage())?.parentElement ?? null;
    while (node) {
      const overflow = getComputedStyle(node).overflowY;
      if (overflow === 'auto' || overflow === 'scroll') {
        node.scrollBy({ left: event.deltaX, top: event.deltaY });
        return;
      }
      node = node.parentElement;
    }
  }

  private onDragMove(event: PointerEvent): void {
    const drag = this.drag;
    const active = this.active();
    if (!drag || !active) return;
    const dx = (event.clientX - drag.startX) * drag.scale;
    const dy = (event.clientY - drag.startY) * drag.scale;
    this.live.set(dragRect(drag.start, drag.handle, dx, dy, active.within));
  }

  private endDrag(): void {
    if (!this.drag) return;
    this.drag = null;
    const rect = this.live();
    const active = this.active();
    this.live.set(null);
    if (rect && active && !sameRect(rect, active.rect)) this.changed.emit(rect);
  }

  private place(page: number, rect: PageRect): ScreenBox | null {
    const box = this.host.pageElement(page)?.getBoundingClientRect();
    const size = this.host.pageSize(page);
    if (!box?.width || !box.height || !size?.width || !size.height) return null;
    return screenRect(rect, box, size);
  }
}
