import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { FeaturePanel } from '../../../../enums/editor-port-feature-panel.enum';
import type { FeatureSelectOption } from '../../../../types/editor-port-feature-select.types';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { DocumentLanguage } from '../../../../enums/export-options-document-language.enum';
import { ExportOption } from '../../../../enums/export-options-export-option.enum';
import { ExportOptionsService } from '../../../export-options/services/export-options/export-options.service';
import { pluralKey } from '../../a11y-plural.util';
import type { A11yFinding } from '../../../../types/accessibility-check.types';
import { A11yBatchKind } from '../../../../enums/accessibility-check-a11y-batch-kind.enum';
import { A11yFix } from '../../../../enums/accessibility-check-a11y-fix.enum';
import { A11yRule } from '../../../../enums/accessibility-check-a11y-rule.enum';
import { A11yScript } from '../../../../enums/accessibility-check-a11y-script.enum';
import { A11ySeverity } from '../../../../enums/accessibility-check-a11y-severity.enum';
import { A11yTagBlock } from '../../../../enums/accessibility-check-a11y-tag-block.enum';
import { A11yTagFailure } from '../../../../enums/accessibility-check-a11y-tag-failure.enum';
import { AccessibilityCheckService } from '../../services/accessibility-check/accessibility-check.service';
import { AccessibilityTagSummaryComponent } from '../accessibility-tag-summary/accessibility-tag-summary.component';
import {
  A11Y_FINDING_KEYS,
  A11Y_FIX_KEYS,
  A11Y_RULE_KEYS,
  A11Y_SAFE_FIX_KEYS,
  A11Y_TAG_BLOCK_KEYS,
  A11Y_TAG_FAILURE_KEYS,
} from '../../../../constants/accessibility-check-panel.constants';

const FIX_FIELD = 'value';
const OPEN_DROPDOWN = '.ng-select-opened';

/**
 * The accessibility check of the open PDF: findings in plain language grouped by how serious they
 * are, each with a link to its page and, where the editor can put it right itself, a quick fix.
 * An untagged file can be tagged here, and the safe fixes applied together with one confirmation.
 * It stays beside the pages (not modal), so the page a finding points at can be read.
 */
@Component({
  selector: 'dc-pdf-accessibility-check-panel',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent, AccessibilityTagSummaryComponent],
  templateUrl: './accessibility-check-panel.component.html',
  styleUrl: './accessibility-check-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessibilityCheckPanelComponent extends FeatureDialog {
  protected readonly service = inject(AccessibilityCheckService);
  protected readonly host = inject(PDF_FEATURE_HOST);
  private readonly translate = inject(TranslateService);
  private readonly exportOptions = inject(ExportOptionsService, { optional: true });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** Escape pressed inside an open dropdown closes the dropdown, not the panel. */
  private escapeInDropdown = false;

  protected readonly Status = TaskStatus;
  protected readonly Fix = A11yFix;
  protected readonly Rule = A11yRule;
  protected readonly Block = A11yTagBlock;
  protected readonly languages: readonly DocumentLanguage[] = [
    DocumentLanguage.Arabic,
    DocumentLanguage.English,
  ];
  protected readonly languageLabels: Record<DocumentLanguage, string> = {
    [DocumentLanguage.Arabic]: 'PDF_EDITOR_EXPORT_LANGUAGE_AR',
    [DocumentLanguage.English]: 'PDF_EDITOR_EXPORT_LANGUAGE_EN',
  };
  protected readonly severityKeys: Record<A11ySeverity, string> = {
    [A11ySeverity.Error]: 'PDF_EDITOR_A11Y_SEVERITY_ERROR',
    [A11ySeverity.Warning]: 'PDF_EDITOR_A11Y_SEVERITY_WARNING',
    [A11ySeverity.Info]: 'PDF_EDITOR_A11Y_SEVERITY_INFO',
  };
  protected readonly severityIcons: Record<A11ySeverity, string> = {
    [A11ySeverity.Error]: 'error',
    [A11ySeverity.Warning]: 'warning',
    [A11ySeverity.Info]: 'info',
  };
  protected readonly ruleKeys: Readonly<Record<A11yRule, string>> = A11Y_RULE_KEYS;
  protected readonly findingKeys: Readonly<Record<A11yRule, string>> = A11Y_FINDING_KEYS;
  protected readonly fixKeys: Readonly<Record<A11yFix, string>> = A11Y_FIX_KEYS;
  protected readonly tagBlockKeys: Readonly<Record<A11yTagBlock, string>> = A11Y_TAG_BLOCK_KEYS;
  protected readonly tagFailureKeys: Readonly<Record<A11yTagFailure, string>> =
    A11Y_TAG_FAILURE_KEYS;

  /** Accessible (tagged) output can be produced here, so an untagged file has a way forward. */
  protected readonly canExportTagged =
    this.exportOptions?.isSupported(ExportOption.Accessible) ?? false;
  /** "Fix all safe items" is waiting for the person to confirm the list of changes. */
  protected readonly confirmingFixAll = signal(false);
  protected readonly languageOptions: readonly FeatureSelectOption[] = this.languages.map(
    value => ({ value, key: this.languageLabels[value] })
  );

  protected readonly summaryKey = computed(() => {
    switch (this.service.status()) {
      case TaskStatus.Working:
        return 'PDF_EDITOR_A11Y_CHECKING';
      case TaskStatus.Failed:
        return 'PDF_EDITOR_A11Y_FAILED';
      case TaskStatus.Done:
        return this.service.report()?.findings.length
          ? 'PDF_EDITOR_A11Y_SUMMARY_COUNTS'
          : 'PDF_EDITOR_A11Y_SUMMARY_NONE';
      default:
        return '';
    }
  });
  /** Each count as a phrase in the right plural form (Arabic has six). */
  protected readonly summaryParams = computed(() => {
    const counts = this.service.counts();
    const lang = this.host.lang();
    const phrase = (prefix: string, n: number): string =>
      String(this.translate.instant(pluralKey(prefix, n, lang), { n }));
    return {
      errors: phrase('PDF_EDITOR_A11Y_COUNT_ERRORS_', counts[A11ySeverity.Error]),
      warnings: phrase('PDF_EDITOR_A11Y_COUNT_WARNINGS_', counts[A11ySeverity.Warning]),
      infos: phrase('PDF_EDITOR_A11Y_COUNT_INFOS_', counts[A11ySeverity.Info]),
    };
  });
  /** What the running (or last) tagging or fix-all says in the live region. */
  protected readonly progressKey = computed(() => {
    const tag = this.service.batch() === A11yBatchKind.Tag;
    switch (this.service.batch() ? this.service.batchStatus() : TaskStatus.Idle) {
      case TaskStatus.Working:
        return tag ? 'PDF_EDITOR_A11Y_TAG_WORKING' : 'PDF_EDITOR_A11Y_FIX_ALL_WORKING';
      case TaskStatus.Done:
        return tag ? 'PDF_EDITOR_A11Y_TAG_DONE' : 'PDF_EDITOR_A11Y_FIX_ALL_DONE';
      default:
        return '';
    }
  });
  protected readonly progressParams = computed(() => ({
    n:
      this.service.batch() === A11yBatchKind.Tag
        ? (this.service.tagSummary()?.elements ?? 0)
        : this.service.batchApplied(),
  }));
  /** The language the text was detected in, when it could be read. */
  protected readonly detectedLanguage = computed<DocumentLanguage | null>(() => {
    switch (this.service.detectedScript()) {
      case A11yScript.Arabic:
        return DocumentLanguage.Arabic;
      case A11yScript.Latin:
        return DocumentLanguage.English;
      default:
        return null;
    }
  });

  constructor() {
    super();
    void this.service.check();
    const root = this.element.nativeElement;
    const noteEscape = (event: KeyboardEvent): void => {
      this.escapeInDropdown =
        event.key === 'Escape' &&
        event.target instanceof Element &&
        event.target.closest(OPEN_DROPDOWN) !== null;
    };
    // Capture phase: the dropdown closes itself on Escape before the event bubbles up to the panel.
    root.addEventListener('keydown', noteEscape, true);
    inject(DestroyRef).onDestroy(() => root.removeEventListener('keydown', noteEscape, true));
  }

  /** The names of the rules that passed, as a list in the language in use. */
  protected passedRules(): string {
    const names = (this.service.report()?.passed ?? []).map(rule =>
      String(this.translate.instant(this.ruleKeys[rule]))
    );
    return new Intl.ListFormat(this.host.lang(), { type: 'conjunction' }).format(names);
  }

  protected languageName(language: DocumentLanguage): string {
    return String(this.translate.instant(this.languageLabels[language]));
  }

  protected safeFixKey(fix: A11yFix): string {
    return A11Y_SAFE_FIX_KEYS[fix] ?? this.fixKeys[fix];
  }

  protected recheck(): void {
    void this.service.check().then(() => this.focusHeading());
  }

  protected apply(event: Event, finding: A11yFinding, fix: A11yFix): void {
    event.preventDefault();
    const field = (event.target as HTMLFormElement).elements.namedItem(FIX_FIELD);
    const value =
      fix === A11yFix.SetLanguage
        ? this.service.selectedLanguage()
        : field instanceof HTMLInputElement || field instanceof HTMLSelectElement
          ? field.value
          : '';
    void this.service.applyFix(finding, fix, value).then(done => {
      if (done) this.focusHeading();
    });
  }

  /** The message of a finding: a tagged figure reads differently from images on an untagged page. */
  protected findingKey(finding: A11yFinding): string {
    return finding.rule === A11yRule.ImageDescription && finding.target
      ? 'PDF_EDITOR_A11Y_FINDING_FIGURE'
      : this.findingKeys[finding.rule];
  }

  protected applyNow(finding: A11yFinding, fix: A11yFix): void {
    void this.service.applyFix(finding, fix, '').then(done => {
      if (done) this.focusHeading();
    });
  }

  protected onLanguagePicked(value: string): void {
    const language = this.languages.find(item => item === value);
    if (language) this.service.selectedLanguage.set(language);
  }

  protected tag(): void {
    void this.service.tagDocument().then(done => this.afterBatch(done));
  }

  protected askFixAll(): void {
    this.confirmingFixAll.set(true);
    this.focusAfterRender('#pdf-a11y-fix-all-title');
  }

  protected cancelFixAll(): void {
    this.confirmingFixAll.set(false);
    this.focusAfterRender('[data-testid="pdf-a11y-fix-all-open"]');
  }

  protected confirmFixAll(): void {
    this.confirmingFixAll.set(false);
    void this.service.fixAll().then(done => this.afterBatch(done));
  }

  protected openExportOptions(): void {
    this.panels.open.set(FeaturePanel.ExportOptions);
  }

  /** Escape backs out of the fix-all confirmation first, then closes the panel. */
  protected override onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.escapeInDropdown) {
      this.escapeInDropdown = false;
      event.stopPropagation();
      return;
    }
    if (event.key === 'Escape' && this.confirmingFixAll()) {
      event.preventDefault();
      event.stopPropagation();
      this.cancelFixAll();
      return;
    }
    super.onKeydown(event);
  }

  /** After tagging, the summary of what it did is the next thing to read. */
  private afterBatch(done: boolean): void {
    if (!done) return;
    if (this.service.tagSummary()) this.focusAfterRender('#pdf-a11y-tag-summary-title');
    else this.focusHeading();
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => this.element.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector }
    );
  }
}
