import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Initials of a person on their colour. Decorative: the control around it names the person. */
@Component({
  selector: 'dc-wce-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './avatar.component.html',
  styleUrl: './avatar.component.scss',
  host: { 'aria-hidden': 'true', '[style.--signer]': 'color()', '[style.--wce-size.px]': 'size()' },
})
export class Avatar {
  readonly name = input.required<string>();
  readonly color = input.required<string>();
  readonly size = input(28);
  protected readonly initials = computed(() =>
    this.name().trim().split(/\s+/).filter(Boolean).map((p) => p[0]).join('').slice(0, 2),
  );
}
