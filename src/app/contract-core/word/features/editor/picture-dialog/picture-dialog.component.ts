import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton.component';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ObjectRef } from '../../../engine/editor';
import { isChartRun } from '../../../engine/chart-ns';
import { Crop } from '../../../engine/model';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import type { Edge } from './types/picture-dialog.types';

const NO_CROP: Crop = { l: 0, t: 0, r: 0, b: 0 };
/** Each pair of opposite edges keeps at least this much of the picture. */
const MIN_KEPT = 0.05;
const MAX_ALT = 500;

/**
 * Word's Format Picture for what contracts need: alternative text that screen readers announce
 * (wp:docPr descr), and a crop from each edge in percent with a live preview (a:srcRect). Only the
 * picture's look changes; its size on the page stays.
 */
@Component({
  selector: 'dc-wce-picture-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Skeleton, TextField, Textarea, TranslatePipe],
  templateUrl: './picture-dialog.component.html',
  styleUrl: './picture-dialog.component.scss',
})
export class PictureDialog {
  readonly picture = input.required<ObjectRef>();
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);

  private readonly info = computed(() => this.session.editor?.objectInfo(this.picture()) ?? null);
  protected readonly src = computed(() => this.info()?.src ?? '');
  /** A chart takes alternative text only: it has no picture to crop. */
  protected readonly isChart = computed(() => {
    const run = this.info()?.run;
    return !!run && isChartRun(run);
  });
  /** The preview picture has decoded; until then its skeleton shows. */
  protected readonly previewLoaded = linkedSignal(() => !this.src());
  protected readonly alt = linkedSignal(() => this.info()?.alt ?? '');
  protected readonly crop = linkedSignal<Crop>(() => ({
    ...NO_CROP,
    ...(this.info()?.crop ?? {}),
  }));
  protected readonly edges: {
    key: Edge;
    label:
      | 'WORD_EDITOR_PICTURE_CROP_LEFT'
      | 'WORD_EDITOR_PICTURE_CROP_TOP'
      | 'WORD_EDITOR_PICTURE_CROP_RIGHT'
      | 'WORD_EDITOR_PICTURE_CROP_BOTTOM';
  }[] = [
    { key: 't', label: 'WORD_EDITOR_PICTURE_CROP_TOP' },
    { key: 'b', label: 'WORD_EDITOR_PICTURE_CROP_BOTTOM' },
    { key: 'l', label: 'WORD_EDITOR_PICTURE_CROP_LEFT' },
    { key: 'r', label: 'WORD_EDITOR_PICTURE_CROP_RIGHT' },
  ];
  protected readonly maxAlt = MAX_ALT;
  protected readonly percent = (v: number) => Math.round(v * 1000) / 10;
  /** The preview shows what stays, as the page will. */
  protected readonly viewBox = computed(() => {
    const c = this.crop();
    return `inset(${c.t * 100}% ${c.r * 100}% ${c.b * 100}% ${c.l * 100}%)`;
  });
  protected readonly cropped = computed(() => Object.values(this.crop()).some(v => v > 0));

  protected setEdge(edge: Edge, text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(n)) return;
    this.crop.update(c => {
      const other: Record<Edge, Edge> = { l: 'r', r: 'l', t: 'b', b: 't' };
      const max = 1 - MIN_KEPT - c[other[edge]];
      return { ...c, [edge]: Math.max(0, Math.min(max, n / 100)) };
    });
  }

  protected reset(): void {
    this.crop.set({ ...NO_CROP });
  }

  protected apply(): void {
    const before = this.info();
    const alt = this.alt().trim();
    const crop = this.cropped() ? this.crop() : null;
    const sameCrop = JSON.stringify(before?.crop ?? null) === JSON.stringify(crop);
    if (alt !== (before?.alt ?? '') || !sameCrop) {
      this.commands.applyPictureLook(this.picture(), {
        ...(alt !== (before?.alt ?? '') ? { alt } : {}),
        ...(sameCrop ? {} : { crop }),
      });
    }
    this.closed.emit();
  }
}
