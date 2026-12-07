import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { enoughPoints, freeformSvg } from '../../../engine/freeform';
import type { DrawPoint, FreeformKind } from '../../../engine/freeform';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';

const SURFACE_W = 360;
const SURFACE_H = 220;
/** The preview uses the same colours a new shape is made with. */
const LINE = '#0f6b5c';
const FILL = '#dcefeb';

/**
 * Draw a polygon, a polyline or a smooth curve: click on the surface to add points, or type them
 * as lines of "x, y" in pixels; Insert places the shape on the page as a freeform (custom geometry).
 */
@Component({
  selector: 'dc-wce-freeform-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Segmented, Textarea, TranslatePipe],
  templateUrl: './freeform-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class FreeformDialog {
  readonly closed = output<void>();
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);

  protected readonly width = SURFACE_W;
  protected readonly height = SURFACE_H;
  protected readonly kind = signal<FreeformKind>('polygon');
  protected readonly points = signal<DrawPoint[]>([]);
  protected readonly ready = computed(() => enoughPoints(this.points(), this.kind()));
  protected readonly text = computed(() => this.points().map(p => `${p.x}, ${p.y}`).join('\n'));
  protected readonly preview = computed(
    () =>
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(freeformSvg(this.points(), this.kind(), SURFACE_W, SURFACE_H, { line: LINE, fill: FILL }))
  );
  protected readonly kinds: SegmentOption<FreeformKind>[] = (
    [
      ['polygon', 'WORD_EDITOR_FREEFORM_POLYGON'],
      ['polyline', 'WORD_EDITOR_FREEFORM_POLYLINE'],
      ['curve', 'WORD_EDITOR_FREEFORM_CURVE'],
      ['closedCurve', 'WORD_EDITOR_FREEFORM_CLOSED_CURVE'],
    ] as const
  ).map(([value, key]) => ({ value, label: this.i18n.t(key), testId: 'freeform-' + value }));

  protected addAt(event: MouseEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)));
    this.points.update(list => [
      ...list,
      { x: clamp(event.clientX - box.left, SURFACE_W), y: clamp(event.clientY - box.top, SURFACE_H) },
    ]);
  }

  protected setText(text: string): void {
    const list: DrawPoint[] = [];
    for (const line of text.split('\n')) {
      const [x, y] = line.split(/[,;\s]+/).map(Number);
      if (Number.isFinite(x) && Number.isFinite(y) && line.trim())
        list.push({ x: Math.max(0, Math.min(SURFACE_W, x)), y: Math.max(0, Math.min(SURFACE_H, y)) });
    }
    this.points.set(list);
  }

  protected undo(): void {
    this.points.update(list => list.slice(0, -1));
  }

  protected clear(): void {
    this.points.set([]);
  }

  protected async apply(): Promise<void> {
    if (!this.ready()) return;
    await this.commands.applyFreeform(this.points(), this.kind());
    this.closed.emit();
  }
}
