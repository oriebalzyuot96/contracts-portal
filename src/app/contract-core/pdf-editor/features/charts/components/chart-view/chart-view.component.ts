import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { pixelsPerPoint } from '../../../shapes/components/shape-live/pdf-shape-live.component';
import { paintChart } from '../../chart-canvas';
import { layoutChart } from '../../chart-layout';
import { chartIsRtl } from '../../chart-overlay';
import { CHART_PALETTE, CHART_PAPER } from '../../../../constants/charts-3.constants';
import type { ChartData } from '../../../../types/charts-chart.types';

/**
 * A chart drawn live from its data onto a canvas sized to the screen's pixels, so its edges stay
 * sharp at every zoom and match what the saved file draws. `paper` puts a white page behind it
 * for places outside a page, such as the dialog's preview.
 */
@Component({
  selector: 'dc-pdf-chart-view',
  imports: [TranslatePipe],
  templateUrl: './chart-view.component.html',
  styleUrl: './chart-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartViewComponent {
  readonly data = input.required<ChartData>();
  /** The chart's box in PDF points. */
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  readonly zoom = input(1);
  readonly paper = input(false);

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    effect(() => {
      const data = this.data();
      const width = this.width();
      const height = this.height();
      const paper = this.paper();
      const scale = pixelsPerPoint(this.zoom(), devicePixelRatio || 1, width, height);
      const canvas = this.canvas().nativeElement;
      canvas.width = Math.max(1, Math.ceil(width * scale));
      canvas.height = Math.max(1, Math.ceil(height * scale));
      const g = canvas.getContext('2d');
      if (!g) return;
      g.scale(scale, scale);
      if (paper) {
        g.fillStyle = CHART_PAPER;
        g.fillRect(0, 0, width, height);
      }
      const family = getComputedStyle(document.body).fontFamily;
      paintChart(g, layoutChart(data, { width, height }, chartIsRtl(data)), CHART_PALETTE, family);
    });
  }
}
