import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeaturePanelsService } from '../../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import { NumberingCommitService } from '../../../page-numbering/services/numbering-commit/numbering-commit.service';
import { PageFramesComponent } from '../../../page-objects/components/page-frames/page-frames.component';
import type { PageFrame, PageRect } from '../../../../types/page-objects.types';
import { ImageEditProblem } from '../../../../enums/page-images-image-edit-problem.enum';
import { ImageFit } from '../../../../enums/page-images-image-fit.enum';
import { PageImagesService } from '../../services/page-images/page-images.service';

const RESULT_KEYS: Partial<Record<NumberingResult, string>> = {
  [NumberingResult.Done]: 'PDF_EDITOR_PAGE_IMAGE_APPLIED',
  [NumberingResult.Failed]: 'PDF_EDITOR_NUMBERING_FAILED',
  [NumberingResult.SignaturesKept]: 'PDF_EDITOR_NUMBERING_SIGNATURES',
  [NumberingResult.Confirming]: 'PDF_EDITOR_NUMBERING_CONFIRM_TEXT',
};

const PROBLEM_KEYS: Record<ImageEditProblem, string> = {
  [ImageEditProblem.NotPicture]: 'PDF_EDITOR_PAGE_IMAGE_NOT_PICTURE',
  [ImageEditProblem.Stale]: 'PDF_EDITOR_PAGE_IMAGE_STALE',
  [ImageEditProblem.CannotCrop]: 'PDF_EDITOR_PAGE_IMAGE_CANNOT_CROP',
};

/**
 * Pictures of the page: click one that is part of the page (a logo, a stamp) to replace it, crop
 * it, delete it from the page, or drag it and its handles to move and resize it. The bar stays at
 * the bottom so the page can be clicked; each change is applied as one step that undo takes back.
 */
@Component({
  selector: 'dc-pdf-page-images',
  imports: [TranslatePipe, MatIconModule, PageFramesComponent],
  providers: [PageImagesService, NumberingCommitService],
  templateUrl: './page-images-bar.component.html',
  styleUrl: './page-images-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageImagesBarComponent {
  protected readonly service = inject(PageImagesService);
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly panels = inject(FeaturePanelsService);
  private readonly translate = inject(TranslateService);

  protected readonly Fit = ImageFit;
  protected readonly fits: readonly { fit: ImageFit; key: string }[] = [
    { fit: ImageFit.Keep, key: 'PDF_EDITOR_PAGE_IMAGE_FIT_KEEP' },
    { fit: ImageFit.Fit, key: 'PDF_EDITOR_PAGE_IMAGE_FIT_FIT' },
  ];
  protected readonly working = computed(() => this.service.status() === TaskStatus.Working);
  protected readonly frames = computed<PageFrame[]>(() =>
    this.service.images().map((image, index) => ({
      id: image.id,
      page: image.page,
      rect: image.rect,
      label: this.translate.instant('PDF_EDITOR_PAGE_IMAGE_LABEL', {
        n: index + 1,
        page: image.page + 1,
      }),
    }))
  );
  protected readonly messageKey = computed(() => {
    const problem = this.service.problem();
    if (problem) return PROBLEM_KEYS[problem];
    if (this.working()) return 'PDF_EDITOR_NUMBERING_WORKING';
    const result = this.service.result();
    return result ? (RESULT_KEYS[result] ?? null) : null;
  });
  protected readonly failed = computed(
    () => !!this.service.problem() || this.service.status() === TaskStatus.Failed
  );

  constructor() {
    effect(() => {
      this.host.documentRevision();
      this.host.currentPage();
      untracked(() => void this.service.load());
    });
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      if (!this.service.cancel()) {
        if (this.service.selectedId()) this.service.select(null);
        else this.close();
      }
    };
    document.addEventListener('keydown', onKey, { capture: true });
    inject(DestroyRef).onDestroy(() =>
      document.removeEventListener('keydown', onKey, { capture: true })
    );
  }

  protected close(): void {
    this.panels.close();
  }

  protected pick(id: string): void {
    this.service.select(id === this.service.selectedId() ? null : id);
  }

  protected place(rect: PageRect): void {
    this.service.place(rect);
  }

  protected chooseFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.service.replace(file);
  }

  protected crop(): void {
    if (this.service.cropping()) void this.service.applyCrop();
    else this.service.startCrop();
  }

  protected applyMove(): void {
    void this.service.applyMove();
  }

  protected remove(): void {
    void this.service.remove();
  }
}
