import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { DocumentLanguage } from '../../../../enums/export-options-document-language.enum';
import { A11yTagError } from '../../a11y-tag-error';
import type {
  A11yBatchRequest,
  A11yFinding,
  A11yGroup,
  A11yPendingFigure,
  A11yReport,
  A11yTagSummary,
} from '../../../../types/accessibility-check.types';
import { PDF_ACCESSIBILITY_CHECKER } from '../../accessibility-checker.token';
import { A11yBatchKind } from '../../../../enums/accessibility-check-a11y-batch-kind.enum';
import { A11yFix } from '../../../../enums/accessibility-check-a11y-fix.enum';
import { A11yRule } from '../../../../enums/accessibility-check-a11y-rule.enum';
import { A11yScript } from '../../../../enums/accessibility-check-a11y-script.enum';
import { A11ySeverity } from '../../../../enums/accessibility-check-a11y-severity.enum';
import { A11yTagBlock } from '../../../../enums/accessibility-check-a11y-tag-block.enum';
import { A11yTagFailure } from '../../../../enums/accessibility-check-a11y-tag-failure.enum';

const SEVERITIES: readonly A11ySeverity[] = [
  A11ySeverity.Error,
  A11ySeverity.Warning,
  A11ySeverity.Info,
];
const FIX_NOTICE = 'PDF_EDITOR_A11Y_FIX_APPLIED';
const BATCH_NOTICES: Readonly<Record<A11yBatchKind, string>> = {
  [A11yBatchKind.Tag]: 'PDF_EDITOR_A11Y_TAG_APPLIED',
  [A11yBatchKind.FixAll]: 'PDF_EDITOR_A11Y_FIX_ALL_APPLIED',
};
/** Fixes done at the press of a button, with nothing to type. */
const VALUELESS_FIXES: readonly A11yFix[] = [
  A11yFix.ShowTitle,
  A11yFix.TabOrder,
  A11yFix.TagDocument,
];
/** The fixes "Fix all safe items" writes: they change how the file is read, never what it shows. */
const SAFE_FIXES: readonly (readonly [A11yRule, A11yFix])[] = [
  [A11yRule.DocumentLanguage, A11yFix.SetLanguage],
  [A11yRule.TitleDisplayed, A11yFix.ShowTitle],
  [A11yRule.Tagged, A11yFix.TagDocument],
];

function languageOfTag(tag: string | null): DocumentLanguage | null {
  const base = tag?.slice(0, 2).toLowerCase();
  if (base === DocumentLanguage.Arabic) return DocumentLanguage.Arabic;
  if (base === DocumentLanguage.English) return DocumentLanguage.English;
  return null;
}

/** Runs the accessibility check on the open document and applies the fixes the panel offers. */
@Injectable()
export class AccessibilityCheckService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly checker = inject(PDF_ACCESSIBILITY_CHECKER);
  private run = 0;

  readonly status = signal<TaskStatus>(TaskStatus.Idle);
  readonly report = signal<A11yReport | null>(null);
  /** The finding whose fix is being written, so its controls can show it. */
  readonly fixing = signal<string | null>(null);
  /** The last fix did not go through (the editor refused it or the file could not be written). */
  readonly fixFailed = signal(false);
  /** How many checks have finished; the panel announces each one. */
  readonly completed = signal(0);

  /** The change written in one go (tagging, fix all) that is running or ran last. */
  readonly batch = signal<A11yBatchKind | null>(null);
  readonly batchStatus = signal<TaskStatus>(TaskStatus.Idle);
  /** How many safe fixes the last batch wrote. */
  readonly batchApplied = signal(0);
  /** Why the last tagging did not go through; null when it did or none ran. */
  readonly tagFailure = signal<A11yTagFailure | null>(null);
  /** What the last tagging did; kept until the next one so the person can work through it. */
  readonly tagSummary = signal<A11yTagSummary | null>(null);

  readonly groups = computed<A11yGroup[]>(() => {
    const findings = this.report()?.findings ?? [];
    return SEVERITIES.map(severity => ({
      severity,
      findings: findings.filter(item => item.severity === severity),
    })).filter(group => group.findings.length);
  });
  readonly counts = computed<Record<A11ySeverity, number>>(() => {
    const findings = this.report()?.findings ?? [];
    const count = (severity: A11ySeverity): number =>
      findings.filter(item => item.severity === severity).length;
    return {
      [A11ySeverity.Error]: count(A11ySeverity.Error),
      [A11ySeverity.Warning]: count(A11ySeverity.Warning),
      [A11ySeverity.Info]: count(A11ySeverity.Info),
    };
  });
  readonly canFix = computed(
    () => this.host.canEdit() && this.fixing() === null && this.batchStatus() !== TaskStatus.Working
  );

  /** The script the check read most of the text in; the panel says it picked the language from it. */
  readonly detectedScript = computed(() => this.report()?.document.script ?? A11yScript.None);
  /**
   * The language the file most likely is in: Arabic text means Arabic; otherwise what the file
   * declares, then Latin text means English, then the language the editor is used in.
   */
  readonly suggestedLanguage = computed<DocumentLanguage>(() => {
    const facts = this.report()?.document;
    if (facts?.script === A11yScript.Arabic) return DocumentLanguage.Arabic;
    const declared = languageOfTag(facts?.language ?? null);
    if (declared) return declared;
    if (facts?.script === A11yScript.Latin) return DocumentLanguage.English;
    return languageOfTag(this.host.lang()) ?? DocumentLanguage.English;
  });
  /** The language picked in the panel; follows the suggestion until the person picks another. */
  readonly selectedLanguage = linkedSignal<DocumentLanguage>(() => this.suggestedLanguage());

  /** Why the document cannot be tagged here, or null when it can. */
  readonly tagBlock = computed<A11yTagBlock | null>(
    () => this.report()?.document.blocked ?? (this.host.canEdit() ? null : A11yTagBlock.ViewOnly)
  );
  /** The safe fixes the check offers now, in the order they are listed. */
  readonly safeFixes = computed<A11yFix[]>(() => {
    const findings = this.report()?.findings ?? [];
    return SAFE_FIXES.filter(([rule, fix]) =>
      findings.some(item => item.rule === rule && item.fixes.includes(fix))
    ).map(([, fix]) => fix);
  });
  /** The images tagging left without a description, each with the finding that describes it. */
  readonly pendingFigures = computed<A11yPendingFigure[]>(() => {
    const queues = new Map<number, string[]>();
    for (const item of this.report()?.findings ?? []) {
      if (item.rule !== A11yRule.ImageDescription || !item.target || item.page === null) continue;
      queues.set(item.page, [...(queues.get(item.page) ?? []), item.id]);
    }
    return (this.tagSummary()?.figurePages ?? []).map(page => ({
      page,
      findingId: queues.get(page)?.shift() ?? null,
    }));
  });

  /** Whether a fix asks for text (a title, a label) before it can be applied. */
  needsValue(fix: A11yFix): boolean {
    return !VALUELESS_FIXES.includes(fix);
  }

  /**
   * Checks the open document, or `written`: the file a fix just handed to the editor. The editor
   * swaps a replaced document in after `replaceDocument` resolves, so reading it back right away
   * could still return the old file and show the fixed finding again.
   */
  async check(written?: Uint8Array): Promise<void> {
    const run = ++this.run;
    this.status.set(TaskStatus.Working);
    try {
      const bytes = written?.slice() ?? (await this.host.documentBytes());
      if (!bytes) throw new Error('No document is open');
      const report = await this.checker.check(bytes);
      if (run !== this.run) return;
      this.report.set(report);
      this.status.set(TaskStatus.Done);
    } catch {
      if (run !== this.run) return;
      this.report.set(null);
      this.status.set(TaskStatus.Failed);
    }
    this.completed.update(count => count + 1);
  }

  /** Writes a fix into the document, swaps it in through the editor and checks again. */
  async applyFix(finding: A11yFinding, fix: A11yFix, value: string): Promise<boolean> {
    if (fix === A11yFix.TagDocument) return this.tagDocument();
    if (!this.canFix() || !finding.fixes.includes(fix)) return false;
    if (this.needsValue(fix) && !value.trim()) return false;
    this.fixing.set(finding.id);
    this.fixFailed.set(false);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const fixed = await this.checker.applyFix(bytes, { fix, finding, value });
      if (!(await this.host.replaceDocument(fixed.slice(), FIX_NOTICE))) throw new Error('Refused');
      await this.check(fixed);
      return true;
    } catch {
      this.fixFailed.set(true);
      return false;
    } finally {
      this.fixing.set(null);
    }
  }

  /** Tags the document in the language picked in the panel, then checks again. */
  tagDocument(): Promise<boolean> {
    if (!this.safeFixes().includes(A11yFix.TagDocument)) return Promise.resolve(false);
    return this.runBatch(A11yBatchKind.Tag, [A11yFix.TagDocument]);
  }

  /** Writes every safe fix the check offers as one change, then checks again. */
  fixAll(): Promise<boolean> {
    return this.runBatch(A11yBatchKind.FixAll, this.safeFixes());
  }

  goToPage(page: number): void {
    this.host.goToPage(page);
  }

  private async runBatch(kind: A11yBatchKind, fixes: readonly A11yFix[]): Promise<boolean> {
    const tag = fixes.includes(A11yFix.TagDocument);
    if (!fixes.length || !this.canFix() || (tag && this.tagBlock())) return false;
    this.batch.set(kind);
    this.batchStatus.set(TaskStatus.Working);
    this.fixFailed.set(false);
    this.tagFailure.set(null);
    if (tag) this.tagSummary.set(null);
    try {
      // Tagging holds the thread for a while; let the progress message reach the screen first.
      await yieldToUi();
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const result = await this.checker.applyBatch(bytes, this.batchRequest(fixes));
      if (!(await this.host.replaceDocument(result.bytes.slice(), BATCH_NOTICES[kind]))) {
        throw new Error('Refused');
      }
      this.tagSummary.set(result.tagging);
      this.batchApplied.set(fixes.length);
      await this.check(result.bytes);
      this.batchStatus.set(TaskStatus.Done);
      return true;
    } catch (error) {
      if (tag && error instanceof A11yTagError) this.tagFailure.set(error.reason);
      else this.fixFailed.set(true);
      this.batchStatus.set(TaskStatus.Failed);
      return false;
    }
  }

  private batchRequest(fixes: readonly A11yFix[]): A11yBatchRequest {
    const facts = this.report()?.document;
    const setLanguage = fixes.includes(A11yFix.SetLanguage) || !facts?.language;
    return {
      language: setLanguage ? this.selectedLanguage() : null,
      showTitle: fixes.includes(A11yFix.ShowTitle),
      tag: fixes.includes(A11yFix.TagDocument),
      title: facts?.title ?? null,
    };
  }
}
