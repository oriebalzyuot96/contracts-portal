import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslateModule } from '@ngx-translate/core';
import { CheckView } from '../../enums/check-view.enum';
import { LineDirection } from '../../enums/line-direction.enum';
import { ReadingRisk } from '../../enums/reading-risk.enum';
import { analyzeReadingOrder, riskyLines } from '../../pdf-reading-order';
import { type ReadingLine } from '../../models/reading-order-reading-line.model';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { groupIssues } from '../../pdf-text-check';
import { TEXT_ISSUE_LABEL } from '../../constants/text-check.constants';
import { type TextIssue } from '../../models/text-check-text-issue.model';
import { type TextIssueKind } from '../../types/text-check-text-issue-kind.types';
import { PdfTextService } from '../../services/text/pdf-text.service';

const KIND_ICON: Record<TextIssueKind, string> = {
  repeatedWord: 'repeat',
  doubleSpace: 'space_bar',
  spaceBeforePunctuation: 'format_clear',
  missingSpaceAfterPunctuation: 'keyboard_tab',
  lowercaseSentence: 'title',
  mixedDigits: 'pin',
  unbalancedBrackets: 'data_object',
};

/**
 * The document check, like Word's: every problem found in the PDF's text, by kind, each with the
 * line it is on. Fix opens the line corrected, ready to apply; Edit opens it as it is.
 */
@Component({
  selector: 'dc-pdf-text-check-panel',
  imports: [TranslateModule, MatIconModule],
  templateUrl: './pdf-text-check-panel.component.html',
  styleUrl: './pdf-text-check-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfTextCheckPanelComponent {
  protected readonly text = inject(PdfTextService);
  protected readonly closed = signal<ReadonlySet<TextIssueKind>>(new Set());
  protected readonly groups = computed(() => groupIssues(this.text.openIssues()));
  private readonly engine = inject(PdfEngine);
  protected readonly View = CheckView;
  protected readonly Risk = ReadingRisk;
  protected readonly Direction = LineDirection;
  protected readonly view = signal(CheckView.Issues);
  protected readonly page = this.engine.currentPage;
  protected readonly reading = signal<readonly ReadingLine[]>([]);
  protected readonly risky = computed(() => riskyLines(this.reading()));
  protected readonly riskKeys: Record<ReadingRisk, string> = {
    [ReadingRisk.RunOrder]: 'PDF_EDITOR_READING_RISK_RUN_ORDER',
    [ReadingRisk.TrailingPunctuation]: 'PDF_EDITOR_READING_RISK_TRAILING',
    [ReadingRisk.Brackets]: 'PDF_EDITOR_READING_RISK_BRACKETS',
    [ReadingRisk.DeclaredDirection]: 'PDF_EDITOR_READING_RISK_DECLARED',
  };
  protected readonly directionKeys: Record<LineDirection, string> = {
    [LineDirection.Ltr]: 'PDF_EDITOR_READING_LTR',
    [LineDirection.Rtl]: 'PDF_EDITOR_READING_RTL',
    [LineDirection.Mixed]: 'PDF_EDITOR_READING_MIXED',
  };

  constructor() {
    effect(() => {
      const page = this.page();
      if (this.view() !== CheckView.Reading) return;
      void this.text.pageLines(page).then(lines => {
        if (this.page() === page) this.reading.set(analyzeReadingOrder(lines));
      });
    });
  }

  protected icon(kind: TextIssueKind): string {
    return KIND_ICON[kind];
  }

  protected label(kind: TextIssueKind): { title: string; hint: string } {
    return TEXT_ISSUE_LABEL[kind];
  }

  protected fixable(issues: readonly TextIssue[]): number {
    return issues.filter(issue => issue.fixed !== null).length;
  }

  /** Up to 30 characters of context either side of the problem. */
  protected before(issue: TextIssue): string {
    const start = Math.max(0, issue.start - 30);
    return (start > 0 ? '…' : '') + issue.line.text.slice(start, issue.start);
  }

  protected marked(issue: TextIssue): string {
    const part = issue.line.text.slice(issue.start, issue.end);
    return part.replace(/ /g, '·') || ' ';
  }

  protected after(issue: TextIssue): string {
    const end = Math.min(issue.line.text.length, issue.end + 30);
    return issue.line.text.slice(issue.end, end) + (end < issue.line.text.length ? '…' : '');
  }

  protected suggestion(issue: TextIssue): string {
    const fixed = issue.fixed ?? '';
    const start = Math.max(0, issue.start - 30);
    const end = Math.min(fixed.length, issue.end + 30);
    return (start > 0 ? '…' : '') + fixed.slice(start, end) + (end < fixed.length ? '…' : '');
  }

  protected show(view: CheckView): void {
    this.view.set(view);
  }

  protected toggle(kind: TextIssueKind): void {
    const next = new Set(this.closed());
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    this.closed.set(next);
  }
}
