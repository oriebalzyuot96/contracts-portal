import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { addGuide, onPage } from '../../pdf-layout';
import { GuideAxis } from '../../types/layout-guide-axis.types';
import { NO_GUIDES } from '../../constants/layout.constants';
import { pageAt } from '../../pdf-page-drop';
import { PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import { pointsToPx, pxPerCm, rulerTicks } from '../../pdf-ruler-ticks';
import type { Colors, Ruler } from '../../types/pdf-rulers.types';
import { PDF_RULER_SIZE } from '../../constants/rulers.constants';
/**
 * Horizontal and vertical rulers in centimetres, measured from the current page's top-left corner,
 * shading the page and the selected field and following the pointer. Dragging from a ruler onto a
 * page adds a guide there: from the top ruler a horizontal one, from the side ruler a vertical one.
 */
@Component({
  selector: 'dc-pdf-rulers',
  imports: [TranslateModule],
  templateUrl: './pdf-rulers.component.html',
  styleUrl: './pdf-rulers.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfRulersComponent {
  /** The scrolling viewer the rulers measure. */
  readonly container = input.required<HTMLElement>();

  private readonly engine = inject(PdfEngine);
  private readonly store = inject(PdfFieldStore);
  private readonly context = inject(PdfEditorContext);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly top = viewChild.required<ElementRef<HTMLCanvasElement>>('top');
  private readonly side = viewChild.required<ElementRef<HTMLCanvasElement>>('side');
  private pointer: { x: number; y: number } | null = null;
  private frame = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => {
      this.engine.zoomPercent();
      this.engine.currentPage();
      this.store.selectedId();
      this.store.fields();
      this.context.rulerGuides();
      this.request();
    });
    afterNextRender(() => {
      const container = this.container();
      const redraw = (): void => this.request();
      const move = (event: PointerEvent): void => {
        this.pointer = { x: event.clientX, y: event.clientY };
        this.request();
      };
      const leave = (): void => {
        this.pointer = null;
        this.request();
      };
      container.addEventListener('scroll', redraw, { passive: true });
      container.addEventListener('pointermove', move, { passive: true });
      container.addEventListener('pointerleave', leave);
      const resize = new ResizeObserver(redraw);
      resize.observe(container);
      destroyRef.onDestroy(() => {
        container.removeEventListener('scroll', redraw);
        container.removeEventListener('pointermove', move);
        container.removeEventListener('pointerleave', leave);
        resize.disconnect();
        cancelAnimationFrame(this.frame);
      });
    });
  }

  /**
   * Drags a new guide out of a ruler: it follows the pointer over the page under it and is added
   * where it is let go on a page. Let go off the pages, nothing is added.
   */
  protected startGuide(axis: GuideAxis, event: PointerEvent): void {
    if (event.button > 0) return;
    event.preventDefault();
    const canvas = event.currentTarget as HTMLElement;
    canvas.setPointerCapture?.(event.pointerId);
    let frame = 0;
    let last = event;
    const place = (): void => {
      frame = 0;
      const boxes = this.engine
        .visiblePages()
        .map(page => ({ page, element: this.engine.pageElement(page) }))
        .filter((entry): entry is { page: number; element: HTMLElement } => !!entry.element)
        .map(({ page, element }) => {
          const rect = element.getBoundingClientRect();
          return { page, left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        });
      const page = pageAt(boxes, last.clientX, last.clientY);
      const box = boxes.find(candidate => candidate.page === page);
      const size = page === null ? null : this.engine.pageSize(page);
      if (page === null || !box || !size) return this.context.guideDraft.set(null);
      const at =
        axis === 'y'
          ? ((last.clientY - box.top) / box.height) * size.height
          : ((last.clientX - box.left) / box.width) * size.width;
      this.context.guideDraft.set(
        onPage(at, axis === 'y' ? size.height : size.width) ? { page, axis, at } : null
      );
    };
    const move = (next: PointerEvent): void => {
      if (next.pointerId !== event.pointerId) return;
      last = next;
      frame ||= requestAnimationFrame(place);
    };
    const end = (done: PointerEvent): void => {
      if (done.pointerId !== event.pointerId) return;
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('pointercancel', end);
      if (done.type === 'pointerup') {
        last = done;
        place();
      }
      const draft = this.context.guideDraft();
      this.context.guideDraft.set(null);
      if (!draft || done.type !== 'pointerup') return;
      const all = new Map(this.context.rulerGuides());
      all.set(draft.page, addGuide(all.get(draft.page) ?? NO_GUIDES, draft.axis, draft.at));
      this.context.rulerGuides.set(all);
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  private request(): void {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private colors(): Colors {
    const css = getComputedStyle(this.host);
    const read = (name: string): string => css.getPropertyValue(name).trim();
    return {
      bar: read('--surface-page'),
      paper: read('--surface'),
      mute: read('--text-muted'),
      accent: read('--brand'),
      line: read('--border'),
      guide: read('--pdf-guide-line'),
    };
  }

  private draw(): void {
    const page = this.engine.currentPage();
    const element = this.engine.pageElement(page);
    const points = this.engine.pageSize(page);
    if (!element || !points) return;
    const top = this.top().nativeElement;
    const side = this.side().nativeElement;
    const pageBox = element.getBoundingClientRect();
    const topBox = top.getBoundingClientRect();
    const sideBox = side.getBoundingClientRect();
    const cm = pxPerCm(pageBox.width, points.width);
    const field = this.store.selected();
    const selected = field && field.page === page ? field : null;
    const colors = this.colors();
    const guides = this.context.rulerGuides().get(page) ?? NO_GUIDES;

    this.paint(top, topBox.width, colors, {
      origin: pageBox.left - topBox.left,
      length: pageBox.width,
      cm,
      band: selected
        ? [
            pointsToPx(selected.position.x, points.width, pageBox.width),
            pointsToPx(selected.position.x + selected.size.width, points.width, pageBox.width),
          ]
        : null,
      pointer: this.pointer ? this.pointer.x - topBox.left : null,
      marks: guides.x.map(
        at => pageBox.left - topBox.left + pointsToPx(at, points.width, pageBox.width)
      ),
      vertical: false,
    });
    this.paint(side, sideBox.height, colors, {
      origin: pageBox.top - sideBox.top,
      length: pageBox.height,
      cm,
      band: selected
        ? [
            pointsToPx(selected.position.y, points.height, pageBox.height),
            pointsToPx(selected.position.y + selected.size.height, points.height, pageBox.height),
          ]
        : null,
      pointer: this.pointer ? this.pointer.y - sideBox.top : null,
      marks: guides.y.map(
        at => pageBox.top - sideBox.top + pointsToPx(at, points.height, pageBox.height)
      ),
      vertical: true,
    });
  }

  private paint(canvas: HTMLCanvasElement, span: number, colors: Colors, ruler: Ruler): void {
    const dpr = devicePixelRatio || 1;
    const width = ruler.vertical ? PDF_RULER_SIZE : span;
    const height = ruler.vertical ? span : PDF_RULER_SIZE;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    const fill = (along: number, size: number, from: number, depth: number): void =>
      ruler.vertical ? g.fillRect(from, along, depth, size) : g.fillRect(along, from, size, depth);

    g.fillStyle = colors.bar;
    g.fillRect(0, 0, width, height);
    g.fillStyle = colors.paper;
    fill(ruler.origin, ruler.length, 0, PDF_RULER_SIZE);
    if (ruler.band) {
      g.fillStyle = colors.accent;
      g.globalAlpha = 0.22;
      fill(ruler.origin + ruler.band[0], ruler.band[1] - ruler.band[0], 0, PDF_RULER_SIZE);
      g.globalAlpha = 1;
    }

    g.fillStyle = colors.mute;
    g.font = '600 9px system-ui, sans-serif';
    g.textBaseline = 'top';
    for (const tick of rulerTicks(ruler.origin, ruler.cm, span)) {
      const depth = tick.major
        ? PDF_RULER_SIZE * 0.5
        : tick.half
          ? PDF_RULER_SIZE * 0.32
          : PDF_RULER_SIZE * 0.18;
      fill(tick.at, 1, PDF_RULER_SIZE - depth, depth);
      if (tick.label === null) continue;
      const text = String(tick.label);
      if (ruler.vertical) {
        g.save();
        g.translate(2, tick.at + 2);
        g.rotate(Math.PI / 2);
        g.translate(0, -9);
        g.fillText(text, 0, 0);
        g.restore();
      } else {
        g.fillText(text, tick.at + 3, 2);
      }
    }

    g.fillStyle = colors.line;
    if (ruler.vertical) g.fillRect(PDF_RULER_SIZE - 1, 0, 1, height);
    else g.fillRect(0, PDF_RULER_SIZE - 1, width, 1);
    g.fillStyle = colors.guide;
    for (const mark of ruler.marks) {
      if (mark < 0 || mark > span) continue;
      const tip = Math.round(mark);
      g.beginPath();
      if (ruler.vertical) {
        g.moveTo(PDF_RULER_SIZE, tip);
        g.lineTo(PDF_RULER_SIZE - 7, tip - 4);
        g.lineTo(PDF_RULER_SIZE - 7, tip + 4);
      } else {
        g.moveTo(tip, PDF_RULER_SIZE);
        g.lineTo(tip - 4, PDF_RULER_SIZE - 7);
        g.lineTo(tip + 4, PDF_RULER_SIZE - 7);
      }
      g.closePath();
      g.fill();
    }
    if (ruler.pointer !== null && ruler.pointer >= 0 && ruler.pointer <= span) {
      g.fillStyle = colors.accent;
      fill(Math.round(ruler.pointer), 1.5, 0, PDF_RULER_SIZE);
    }
  }
}
