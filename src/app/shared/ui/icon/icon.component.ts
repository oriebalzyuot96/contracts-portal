import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconName } from './icon.types';

/** Renders an SVG file from /icons as a CSS mask, so it takes `currentColor` and is cached once. */
@Component({
  selector: 'app-icon',
  templateUrl: './icon.component.html',
  styleUrl: './icon.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.--icon-url]': 'url()',
    '[style.--icon-size]': 'size()',
  },
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  protected readonly url = computed(() => `url(icons/${this.name()}.svg)`);
}
