import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import { NumberingTab } from '../../../../enums/page-numbering-numbering-tab.enum';
import { NumberingCommitService } from '../../services/numbering-commit/numbering-commit.service';
import { BatesTabComponent } from '../bates-tab/bates-tab.component';
import { LabelsTabComponent } from '../labels-tab/labels-tab.component';
import { TocTabComponent } from '../toc-tab/toc-tab.component';
import type { NumberingTabItem } from '../../../../models/page-numbering-numbering-tab-item.model';
const MESSAGE_KEYS: Readonly<Partial<Record<NumberingResult, string>>> = {
  [NumberingResult.Done]: 'PDF_EDITOR_NUMBERING_DONE',
  [NumberingResult.Confirming]: 'PDF_EDITOR_NUMBERING_CONFIRM_TEXT',
  [NumberingResult.SignaturesKept]: 'PDF_EDITOR_NUMBERING_SIGNATURES',
  [NumberingResult.Failed]: 'PDF_EDITOR_NUMBERING_FAILED',
};

/**
 * Page numbering in one dialog: a running (Bates) number on the pages, the logical page labels,
 * and the table of contents. Each tab writes its own change as one step in the version history.
 */
@Component({
  selector: 'dc-pdf-bates-panel',
  imports: [TranslatePipe, MatIconModule, BatesTabComponent, LabelsTabComponent, TocTabComponent],
  templateUrl: './bates-panel.component.html',
  styleUrl: './bates-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BatesPanelComponent extends FeatureDialog {
  protected readonly commit = inject(NumberingCommitService);

  protected readonly Tab = NumberingTab;
  protected readonly tab = signal(NumberingTab.Bates);
  protected readonly tabs: readonly NumberingTabItem[] = [
    { id: NumberingTab.Bates, labelKey: 'PDF_EDITOR_BATES_TAB', icon: 'pin' },
    { id: NumberingTab.Labels, labelKey: 'PDF_EDITOR_LABELS_TAB', icon: 'format_list_numbered' },
    { id: NumberingTab.Toc, labelKey: 'PDF_EDITOR_TOC_TAB', icon: 'toc' },
  ];

  protected readonly message = computed(() => {
    const result = this.commit.result();
    const key = result ? MESSAGE_KEYS[result] : undefined;
    return key ? { key, alert: result !== NumberingResult.Done } : null;
  });
  protected readonly working = computed(() => this.commit.status() === TaskStatus.Working);

  constructor() {
    super();
    this.commit.reset();
  }

  protected select(tab: NumberingTab): void {
    if (tab === this.tab()) return;
    this.tab.set(tab);
    this.commit.reset();
  }

  protected onTabKeydown(event: KeyboardEvent, index: number): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const tab = event.currentTarget as HTMLElement;
    const rtl = getComputedStyle(tab).direction === 'rtl';
    const move = rtl ? -step : step;
    let target = -1;
    if (move) target = (index + move + this.tabs.length) % this.tabs.length;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = this.tabs.length - 1;
    if (target < 0) return;
    event.preventDefault();
    this.select(this.tabs[target].id);
    const tabs = tab.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]');
    queueMicrotask(() => tabs?.[target]?.focus());
  }
}
