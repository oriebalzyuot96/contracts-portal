import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { injectIsRtl, injectLanguage } from '../../../safety-shared/feature-direction';
import { LtvEntryKind } from '../../../../enums/signature-ltv-ltv-entry-kind.enum';
import { TimestampCheck } from '../../../../enums/signature-ltv-timestamp-check.enum';
import { LTV_STANDING_ICONS, LTV_STANDING_KEYS } from '../../../../constants/signature-ltv.constants';
import type { SignatureLtvInfo } from '../../../../types/signature-ltv.types';

/**
 * The long-term information of one signature in plain words: whether it has a timestamp (when,
 * and from which authority) and whether proof that its certificate was not revoked is stored in
 * the file. Presentational: give it the information and it shows it.
 */
@Component({
  selector: 'dc-pdf-signature-ltv',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './signature-ltv.component.html',
  styleUrl: './signature-ltv.component.scss',
})
export class SignatureLtvComponent {
  readonly info = input<SignatureLtvInfo | null>(null);

  private readonly language = injectLanguage();

  protected readonly rtl = injectIsRtl();
  protected readonly LtvEntryKind = LtvEntryKind;
  protected readonly TimestampCheck = TimestampCheck;
  protected readonly standingKeys = LTV_STANDING_KEYS;
  protected readonly standingIcons = LTV_STANDING_ICONS;

  private readonly dates = computed(
    () =>
      new Intl.DateTimeFormat(this.language().startsWith('ar') ? 'ar-u-nu-latn' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
  );
  protected readonly timestampTime = computed(() => this.format(this.info()?.timestamp?.time));
  protected readonly documentTimestampTime = computed(() =>
    this.format(this.info()?.documentTimestampAt)
  );

  private format(date: Date | null | undefined): string {
    return date ? this.dates().format(date) : '';
  }
}
