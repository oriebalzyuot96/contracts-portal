import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { InlineSvgComponent } from '../../../../../shared/components/ui/inline-svg/inline-svg.component';
import { IconNameRef } from './icon-name.enum';
import { iconUrl } from './icon-url';

/** Decorative glyph from the editor's icon set; the control around it carries the accessible name. */
@Component({
  selector: 'dc-wce-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InlineSvgComponent],
  host: { 'aria-hidden': 'true', class: 'wce-icon', '[style.--wce-icon-size.px]': 'size()' },
  templateUrl: './icon.component.html',
  styleUrl: './icon.component.scss',
})
export class Icon {
  readonly name = input.required<IconNameRef>();
  readonly size = input(18);
  protected readonly path = computed(() => iconUrl(this.name()));
  protected readonly box = computed(() => ({ width: String(this.size()), height: String(this.size()) }));
}
