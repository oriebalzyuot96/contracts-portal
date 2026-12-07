import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AppearanceService } from '../../../core/services/appearance/appearance.service';
import { SkeletonKind, SkeletonKindRef } from '../../../core/enums/skeleton-kind.enum';

const DEFAULT_ROWS: Record<SkeletonKind, number> = {
  panel: 6,
  thumbs: 3,
  preview: 1,
  chips: 3,
  lines: 4,
};

/**
 * The shape of content that is still loading: a side panel, page thumbnails, a dialog preview,
 * collaborator chips or text lines. Every design shows the shape; only the Advanced design adds
 * the moving shimmer (and reduced motion stills it). Hidden from assistive technology: the
 * loading region itself carries aria-busy.
 */
@Component({
  selector: 'dc-wce-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './skeleton.component.html',
  styleUrl: './skeleton.component.scss',
  host: {
    'aria-hidden': 'true',
    class: 'wce-skeleton-host',
    '[class.wce-side]': "kind() === 'panel'",
    '[attr.data-kind]': 'kind()',
    '[attr.data-shimmer]': "shimmer() ? 'on' : 'off'",
    '[attr.data-testid]': 'testId()',
  },
})
export class Skeleton {
  readonly kind = input<SkeletonKindRef>(SkeletonKind.Lines);
  readonly rows = input<number | null>(null);
  readonly testId = input<string | null>('skeleton');
  private readonly appearance = inject(AppearanceService, { optional: true });
  protected readonly shimmer = computed(() => !!this.appearance?.advanced());
  protected readonly items = computed(() =>
    Array.from({ length: this.rows() ?? DEFAULT_ROWS[this.kind()] }, (_, i) => i)
  );
}
