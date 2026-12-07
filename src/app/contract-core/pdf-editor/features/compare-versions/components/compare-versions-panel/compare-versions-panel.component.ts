import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { injectIsRtl } from '../../../safety-shared/feature-direction';
import {
  CHANGE_KIND_ICONS,
  CHANGE_KIND_KEYS,
  COMPARE_FAILURE_KEYS,
  COMPARE_NOTE_KEYS,
  LISTED_CHANGES,
} from '../../../../constants/compare-versions.constants';
import type { CompareSettings } from '../../../../types/compare-versions.types';
import { VersionSide } from '../../../../enums/compare-versions-version-side.enum';
import { CompareVersionsService } from '../../services/compare-versions/compare-versions.service';
import { CompareReportService } from '../../services/compare-report/compare-report.service';
import { injectCompareReportOffered } from '../../../../pdf-features';

/**
 * The compare tab of the document tools: pick another version, read a summary of what changed,
 * and step through the changes word by word.
 */
@Component({
  selector: 'dc-pdf-compare-versions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MatIconModule],
  providers: [CompareReportService],
  templateUrl: './compare-versions-panel.component.html',
  styleUrl: './compare-versions-panel.component.scss',
})
export class CompareVersionsPanelComponent {
  protected readonly compare = inject(CompareVersionsService);
  protected readonly report = inject(CompareReportService);
  protected readonly reportOffered = injectCompareReportOffered();

  protected readonly rtl = injectIsRtl();
  protected readonly VersionSide = VersionSide;
  protected readonly ReportStatus = TaskStatus;
  protected readonly kindKeys = CHANGE_KIND_KEYS;
  protected readonly kindIcons = CHANGE_KIND_ICONS;
  protected readonly noteKeys = COMPARE_NOTE_KEYS;
  protected readonly listedLimit = LISTED_CHANGES;

  protected readonly working = computed(() => this.compare.status() === TaskStatus.Working);
  protected readonly failureKey = computed(() => {
    const failure = this.compare.failure();
    return failure ? COMPARE_FAILURE_KEYS[failure] : null;
  });
  protected readonly listed = computed(() => this.compare.changes().slice(0, LISTED_CHANGES));
  protected readonly capped = computed(() => this.compare.changes().length > LISTED_CHANGES);

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.compare.compareWith(file);
  }

  protected downloadReport(): void {
    void this.report.download();
  }

  protected setSide(side: VersionSide): void {
    void this.compare.setChosenSide(side);
  }

  protected toggle(setting: keyof CompareSettings, event: Event): void {
    void this.compare.updateSettings({ [setting]: (event.target as HTMLInputElement).checked });
  }
}
