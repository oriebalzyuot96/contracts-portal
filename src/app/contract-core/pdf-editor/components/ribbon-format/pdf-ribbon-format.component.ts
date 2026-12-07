import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslateModule } from '@ngx-translate/core';
import { CharTransform } from '../../enums/char-transform.enum';
import { ListKind } from '../../enums/list-kind.enum';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { LINE_HEIGHTS } from '../../constants/text-edit.constants';
import { PdfSelect } from '../select/pdf-select.component';
import { useTextFormat } from '../format-bar/pdf-format-model';
import { ribbonFormatLevel } from './pdf-ribbon-format-level';

/**
 * The Text tab's formatting groups: Font, Paragraph, Spacing and Clause style, for the selected
 * box. A narrower ribbon moves the last groups into one More menu, in that order of priority;
 * on a phone every group stays in a row that scrolls.
 */
@Component({
  selector: 'dc-pdf-ribbon-format',
  imports: [TranslateModule, MatIconModule, MatTooltipModule, MatMenuModule, PdfSelect],
  templateUrl: './pdf-ribbon-format.component.html',
  styleUrl: './pdf-ribbon-format.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-level]': 'level()' },
})
export class PdfRibbonFormatComponent {
  protected readonly CharTransform = CharTransform;
  protected readonly ListKind = ListKind;
  protected readonly lineHeights = LINE_HEIGHTS;
  protected readonly fmt = useTextFormat();
  protected readonly features = inject(PdfEditorContext).features;
  protected readonly text = this.fmt.text;
  protected readonly level = signal(0);
  protected readonly editable = computed(() => {
    const box = this.fmt.box();
    return !!box && (!box.kind || box.kind === 'text');
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() =>
        this.level.set(ribbonFormatLevel(host.clientWidth))
      );
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
