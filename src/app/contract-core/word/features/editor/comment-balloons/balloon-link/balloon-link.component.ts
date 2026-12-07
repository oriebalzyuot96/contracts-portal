import { ChangeDetectionStrategy, Component, ElementRef, viewChild } from '@angular/core';

/**
 * The dashed connectors from each comment's anchor in the text to its balloon. Art host: the only
 * place the balloons draw SVG. Paths change on every layout pass, so they are drawn directly.
 */
@Component({
  selector: 'dc-wce-balloon-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './balloon-link.component.html',
  styleUrl: './balloon-link.component.scss',
  host: { 'aria-hidden': 'true' },
})
export class BalloonLink {
  private readonly rest = viewChild.required<ElementRef<SVGPathElement>>('rest');
  private readonly focus = viewChild.required<ElementRef<SVGPathElement>>('focus');

  /** `rest` holds the other cards' connectors, `focused` the focused card's one. */
  draw(rest: string, focused: string): void {
    this.rest().nativeElement.setAttribute('d', rest);
    this.focus().nativeElement.setAttribute('d', focused);
  }
}
