import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import {
  DATE_PICTURES,
  DateCalendar,
  dateFieldCode,
  DateLang,
  DateStyle,
  formatDate,
} from '../../../engine/date-formats';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';

/**
 * Word's Date and Time: the formats written out for now, in the Gregorian or Umm al-Qura Hijri
 * calendar, Arabic or English; with "Update automatically" it goes in as a DATE or TIME field.
 */
@Component({
  selector: 'dc-wce-date-time-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, Segmented, TranslatePipe],
  templateUrl: './date-time-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class DateTimeDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly now = new Date();
  private readonly rtl = this.session.fmt().rtl;
  protected readonly calendar = signal<DateCalendar>(DateCalendar.Gregory);
  protected readonly lang = signal<DateLang>(this.rtl ? DateLang.Ar : DateLang.En);
  protected readonly arabicDigits = signal(this.rtl);
  protected readonly picture = signal(DATE_PICTURES[0]);
  protected readonly automatic = signal(false);

  protected readonly calendarOptions: SegmentOption<DateCalendar>[] = [
    {
      value: DateCalendar.Gregory,
      label: this.t('WORD_EDITOR_DATE_GREGORIAN'),
      testId: 'date-gregorian',
    },
    { value: DateCalendar.Hijri, label: this.t('WORD_EDITOR_DATE_HIJRI'), testId: 'date-hijri' },
  ];
  protected readonly langOptions: SegmentOption<DateLang>[] = [
    { value: DateLang.Ar, label: 'العربية', lang: 'ar', testId: 'date-lang-ar' },
    { value: DateLang.En, label: 'English', lang: 'en', testId: 'date-lang-en' },
  ];

  private readonly style = computed<DateStyle>(() => ({
    calendar: this.calendar(),
    lang: this.lang(),
    arabicDigits: this.arabicDigits(),
  }));
  protected readonly formats = computed(() =>
    DATE_PICTURES.map(picture => ({ picture, text: formatDate(picture, this.now, this.style()) }))
  );

  protected move(event: KeyboardEvent) {
    const list = DATE_PICTURES;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = list[(list.indexOf(this.picture()) + step + list.length) % list.length];
    this.picture.set(next);
    (event.currentTarget as HTMLElement)
      .querySelector<HTMLElement>(`[data-picture="${CSS.escape(next)}"]`)
      ?.focus();
  }

  protected apply(): void {
    const picture = this.picture();
    const text = formatDate(picture, new Date(), this.style());
    this.commands.insertDateTime(
      text,
      this.automatic() ? dateFieldCode(picture, this.calendar()) : null
    );
    this.closed.emit();
  }
}
