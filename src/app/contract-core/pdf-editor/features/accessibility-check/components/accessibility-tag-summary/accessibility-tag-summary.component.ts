import { ChangeDetectionStrategy, Component, computed, ElementRef, inject } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AutoTagWarning } from '@contract-core/pdf-library/accessibility/autotag';
import { isArabicTag } from '@contract-core/pdf-library/accessibility/autotag/script';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import type { A11yPendingFigure } from '../../../../types/accessibility-check.types';
import { AccessibilityCheckService } from '../../services/accessibility-check/accessibility-check.service';

const ENGLISH = /^en(-|$)/i;
const PANEL = '[data-testid="pdf-a11y-panel"]';
const FIELD = 'input, select, textarea';

/**
 * What the last tagging did, in plain words: elements created, pages that need text recognition,
 * images still waiting for a description (each with a way to describe it) and things worth a
 * look. Shown inside the accessibility check panel, whose findings hold the describe fixes.
 */
@Component({
  selector: 'dc-pdf-accessibility-tag-summary',
  imports: [TranslatePipe],
  templateUrl: './accessibility-tag-summary.component.html',
  styleUrl: './accessibility-tag-summary.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessibilityTagSummaryComponent {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly translate = inject(TranslateService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly service = inject(AccessibilityCheckService);

  protected readonly warningKeys: Record<AutoTagWarning, string> = {
    [AutoTagWarning.SharedOperator]: 'PDF_EDITOR_A11Y_TAG_WARN_SHARED_TEXT',
    [AutoTagWarning.FormTextMerged]: 'PDF_EDITOR_A11Y_TAG_WARN_FORM_TEXT',
    [AutoTagWarning.LinkWithoutText]: 'PDF_EDITOR_A11Y_TAG_WARN_LINK',
    [AutoTagWarning.HeaderRowAssumed]: 'PDF_EDITOR_A11Y_TAG_WARN_HEADER_ROW',
    [AutoTagWarning.AltFromCaption]: 'PDF_EDITOR_A11Y_TAG_WARN_CAPTION',
    [AutoTagWarning.OldMarkedContentRemoved]: 'PDF_EDITOR_A11Y_TAG_WARN_OLD_MARKS',
    [AutoTagWarning.FormMarkedContentKept]: 'PDF_EDITOR_A11Y_TAG_WARN_FORM_MARKS',
  };

  /** The pages that need text recognition, as a list in the language in use. */
  protected readonly ocrPages = computed(() =>
    new Intl.ListFormat(this.host.lang(), { type: 'conjunction' }).format(
      (this.service.tagSummary()?.ocrPages ?? []).map(page => String(page + 1))
    )
  );

  /** The language written into the file, by name when the editor knows it. */
  protected languageName(tag: string): string {
    if (isArabicTag(tag)) return String(this.translate.instant('PDF_EDITOR_EXPORT_LANGUAGE_AR'));
    if (ENGLISH.test(tag)) return String(this.translate.instant('PDF_EDITOR_EXPORT_LANGUAGE_EN'));
    return tag;
  }

  /** Shows the image's page and moves focus to its description fix, when the check lists one. */
  protected describe(figure: A11yPendingFigure): void {
    this.service.goToPage(figure.page);
    if (!figure.findingId) return;
    const panel = this.element.nativeElement.closest(PANEL) ?? this.element.nativeElement;
    const item = [...panel.querySelectorAll<HTMLElement>('[data-finding-id]')].find(
      node => node.dataset['findingId'] === figure.findingId
    );
    item?.querySelector<HTMLElement>(FIELD)?.focus();
  }
}
