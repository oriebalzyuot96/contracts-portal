import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { injectIsRtl, injectLanguage } from '../safety-shared/feature-direction';
import { RedactionCheck } from '../../enums/redaction-check.enum';
import { RedactionFailure } from '../../enums/redaction-failure.enum';
import { RedactionStage } from '../../enums/redaction-stage.enum';
import { PdfRedactionService } from './pdf-redaction.service';

const FAILURE_KEYS: Readonly<Record<RedactionFailure, string>> = {
  [RedactionFailure.NoDocument]: 'PDF_EDITOR_REDACTION_FAILED_NO_DOCUMENT',
  [RedactionFailure.Unreadable]: 'PDF_EDITOR_REDACTION_FAILED_UNREADABLE',
  [RedactionFailure.NotVerified]: 'PDF_EDITOR_REDACTION_FAILED_NOT_VERIFIED',
  [RedactionFailure.NotSaved]: 'PDF_EDITOR_REDACTION_FAILED_NOT_SAVED',
};

/** The phrase for a number of boxes, by the language's plural category (Arabic uses all six). */
const BOX_KEYS: Readonly<Record<Intl.LDMLPluralRule, string>> = {
  zero: 'PDF_EDITOR_REDACTION_COUNT_BOXES_ZERO',
  one: 'PDF_EDITOR_REDACTION_COUNT_BOXES_ONE',
  two: 'PDF_EDITOR_REDACTION_COUNT_BOXES_TWO',
  few: 'PDF_EDITOR_REDACTION_COUNT_BOXES_FEW',
  many: 'PDF_EDITOR_REDACTION_COUNT_BOXES_MANY',
  other: 'PDF_EDITOR_REDACTION_COUNT_BOXES_OTHER',
};

/** The phrase for a number of pages, by the language's plural category. */
const PAGE_KEYS: Readonly<Record<Intl.LDMLPluralRule, string>> = {
  zero: 'PDF_EDITOR_REDACTION_COUNT_PAGES_ZERO',
  one: 'PDF_EDITOR_REDACTION_COUNT_PAGES_ONE',
  two: 'PDF_EDITOR_REDACTION_COUNT_PAGES_TWO',
  few: 'PDF_EDITOR_REDACTION_COUNT_PAGES_FEW',
  many: 'PDF_EDITOR_REDACTION_COUNT_PAGES_MANY',
  other: 'PDF_EDITOR_REDACTION_COUNT_PAGES_OTHER',
};

/** The plural category of `count` in `lang`; one and other where the language is unknown. */
function pluralOf(count: number, lang: string): Intl.LDMLPluralRule {
  try {
    return new Intl.PluralRules(lang).select(count);
  } catch {
    return count === 1 ? 'one' : 'other';
  }
}

/**
 * The redaction flow beside the pages: the review list of boxes, the confirmation that says the
 * removal is permanent, progress while it is applied, and the verified result or the failure.
 */
@Component({
  selector: 'dc-pdf-redaction-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, TranslatePipe, MatIconModule],
  templateUrl: './pdf-redaction-panel.component.html',
  styleUrl: './pdf-redaction-panel.component.scss',
})
export class PdfRedactionPanelComponent {
  private readonly service = inject(PdfRedactionService);
  private readonly translate = inject(TranslateService);
  private readonly language = injectLanguage();

  protected readonly rtl = injectIsRtl();
  protected readonly stage = this.service.stage;
  protected readonly wholePictures = this.service.wholePictures;
  protected readonly items = this.service.items;
  protected readonly pending = this.service.pending;
  protected readonly result = this.service.result;
  protected readonly Stage = RedactionStage;
  protected readonly pages = computed(() => new Set(this.items().map(item => item.page)).size);
  /** The confirmation's counts as phrases in the language's plural form (Arabic has six). */
  protected readonly confirmParams = computed(() => {
    const lang = this.language();
    const phrase = (keys: Readonly<Record<Intl.LDMLPluralRule, string>>, n: number): string =>
      String(this.translate.instant(keys[pluralOf(n, lang)], { n }));
    return {
      boxes: phrase(BOX_KEYS, this.items().length),
      pages: phrase(PAGE_KEYS, this.pages()),
    };
  });
  protected readonly failureKey = computed(() => {
    const failure = this.result()?.failure;
    return failure ? FAILURE_KEYS[failure] : null;
  });
  protected readonly leaked = computed(() =>
    (this.result()?.checks ?? []).filter(check => check.outcome === RedactionCheck.Leaked)
  );

  protected review(): void {
    this.service.requestReview();
  }

  protected reveal(id: string): void {
    this.service.reveal(id);
  }

  protected remove(id: string): void {
    this.service.remove(id);
  }

  protected askConfirmation(): void {
    this.service.askConfirmation();
  }

  protected back(): void {
    this.service.backToReview();
  }

  protected close(): void {
    this.service.close();
  }

  protected apply(): void {
    void this.service.apply();
  }
}
