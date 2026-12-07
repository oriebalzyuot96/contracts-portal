import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { PartNameSource, SplitSkipReason } from '@contract-core/pdf-library/split';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import type { FeatureSelectOption } from '../../../../types/editor-port-feature-select.types';
import { featureOptions } from '../../../editor-port/feature-select.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { SplitBlockReason } from '../../../../enums/split-bookmarks-split-block-reason.enum';
import { SplitStage } from '../../../../enums/split-bookmarks-split-stage.enum';
import { SplitBookmarksService } from '../../services/split-bookmarks/split-bookmarks.service';

function pick<T extends string>(values: readonly T[], value: string): T | undefined {
  return values.find(item => item === value);
}

/**
 * Split by bookmarks: choose the outline level and how files are named, see the parts with their
 * pages and the bookmarks that start none (and why), and download each part or all of them as a
 * ZIP file, with progress and a way to stop on large documents.
 */
@Component({
  selector: 'dc-pdf-split-bookmarks-panel',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent],
  templateUrl: './split-bookmarks-panel.component.html',
  styleUrl: './split-bookmarks-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplitBookmarksPanelComponent extends FeatureDialog {
  protected readonly service = inject(SplitBookmarksService);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject(PDF_FEATURE_HOST);

  protected readonly Stage = SplitStage;
  protected readonly namings: readonly PartNameSource[] = [
    PartNameSource.Title,
    PartNameSource.NumberedTitle,
  ];
  protected readonly namingKeys: Record<PartNameSource, string> = {
    [PartNameSource.Title]: 'PDF_EDITOR_SPLIT_NAMING_TITLE',
    [PartNameSource.NumberedTitle]: 'PDF_EDITOR_SPLIT_NAMING_NUMBERED',
  };
  protected readonly namingOptions = featureOptions(this.namings, this.namingKeys);
  protected readonly levelOptions = computed((): readonly FeatureSelectOption[] =>
    this.service
      .levels()
      .map(level =>
        level === 1
          ? { value: level, key: 'PDF_EDITOR_SPLIT_LEVEL_TOP' }
          : { value: level, key: 'PDF_EDITOR_SPLIT_LEVEL_N', params: { n: level } }
      )
  );
  protected readonly skipKeys: Record<SplitSkipReason, string> = {
    [SplitSkipReason.NoDestination]: 'PDF_EDITOR_SPLIT_SKIP_NO_DESTINATION',
    [SplitSkipReason.UnresolvedDestination]: 'PDF_EDITOR_SPLIT_SKIP_UNRESOLVED',
  };
  protected readonly blockKeys: Record<SplitBlockReason, string> = {
    [SplitBlockReason.Protected]: 'PDF_EDITOR_SPLIT_BLOCKED_PROTECTED',
    [SplitBlockReason.Unreadable]: 'PDF_EDITOR_SPLIT_BLOCKED_UNREADABLE',
  };

  /** The work under way can be stopped. */
  protected readonly stoppable = computed(() => {
    const stage = this.service.stage();
    return (
      stage === SplitStage.Analysing || stage === SplitStage.Saving || stage === SplitStage.Zipping
    );
  });

  constructor() {
    super();
    void this.service.open();
    let wasStoppable = false;
    // The Stop button goes away with the work it stops; focus must not be lost with it.
    effect(() => {
      const stoppable = this.stoppable();
      if (wasStoppable && !stoppable && this.focusOnStopOrLost()) this.focusHeading();
      wasStoppable = stoppable;
    });
  }

  protected onLevel(choice: string): void {
    const level = Number(choice);
    if (Number.isFinite(level)) this.service.patch({ level });
  }

  protected onNaming(choice: string): void {
    const nameFrom = pick(this.namings, choice);
    if (nameFrom) this.service.patch({ nameFrom });
  }

  /** Titles as a list in the person's language (Arabic commas in Arabic). */
  protected list(titles: readonly string[]): string {
    return new Intl.ListFormat(this.host.lang(), { type: 'unit' }).format(titles);
  }

  protected download(index: number): void {
    void this.service.downloadPart(index);
  }

  protected downloadAll(): void {
    void this.service.downloadAll();
  }

  protected stop(): void {
    this.service.cancel();
    this.focusHeading();
  }

  private focusOnStopOrLost(): boolean {
    const active = this.document.activeElement;
    return (
      !active ||
      active === this.document.body ||
      active.getAttribute('data-testid') === 'pdf-split-stop'
    );
  }
}
