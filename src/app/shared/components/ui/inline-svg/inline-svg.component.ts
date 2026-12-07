import {
  Component,
  OnChanges,
  OnInit,
  OnDestroy,
  SimpleChanges,
  ChangeDetectorRef,
  NgZone,
  inject,
  input,
  ChangeDetectionStrategy,
  ElementRef,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { SvgCacheService } from '../../../services/svg-cache.service';
import { Subscription } from 'rxjs';
import { SvgSizeOptions } from './inline-svg.interfaces';

const SAFE_PAINT = /^[#\w(),.%\s-]{1,64}$/;
const SAFE_LENGTH = /^[\d.]{1,6}(?:px|em|rem|%)?$/;
/** A line icon (no fill, stroked in currentColor): it takes a colour on its lines, never as a fill. */
const OUTLINE_ICON = /<svg\b(?=[^>]*\bfill="none")(?=[^>]*\bstroke="currentColor")[^>]*>/;

@Component({
  imports: [],
  standalone: true,
  selector: 'dc-inline-svg',
  host: {
    '[style.color]': 'tokenColour()',
  },
  templateUrl: './inline-svg.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './inline-svg.component.scss',
})
export class InlineSvgComponent implements OnInit, OnChanges, OnDestroy {
  private svgCache = inject(SvgCacheService);
  private sanitizer = inject(DomSanitizer);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private rawSvg: string | null = null;
  private currentPath: string | null = null;
  private subscription: Subscription | null = null;

  readonly svgPath = input.required<string>();
  readonly fillColor = input<string>();
  readonly svgOptions = input<SvgSizeOptions>();

  sanitizedSvg: SafeHtml | null = null;

  /** A token colour such as var(--text-primary) cannot sit in an SVG fill attribute, so it paints through currentColor. */
  protected tokenColour(): string | null {
    const fill = this.fillColor();
    return fill?.startsWith('var(') ? fill : null;
  }

  private paint(): string | undefined {
    if (this.tokenColour()) return 'currentColor';
    const fill = this.fillColor();
    return fill && SAFE_PAINT.test(fill) ? fill : undefined;
  }

  ngOnInit(): void {
    const svgPath = this.svgPath();
    if (svgPath && !this.currentPath) {
      this.loadSvg(svgPath);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    const svgPath = this.svgPath();
    if (changes['svgPath'] && svgPath && this.currentPath !== svgPath) {
      this.loadSvg(svgPath);
    } else if ((changes['svgOptions'] || changes['fillColor']) && this.rawSvg) {
      this.processSvg();
    }
  }

  ngOnDestroy(): void {
    if (this.subscription) {
      this.subscription.unsubscribe();
      this.subscription = null;
    }
  }

  private loadSvg(path: string) {
    if (this.subscription) {
      this.subscription.unsubscribe();
    }

    this.currentPath = path;
    this.rawSvg = null; // Reset to show loading state

    this.subscription = this.svgCache.getSvg(path, this.host).subscribe({
      next: svg => {
        if (this.currentPath === path) {
          this.ngZone.run(() => {
            this.rawSvg = svg;
            this.processSvg();
            this.cdr.markForCheck();
          });
        }
      },
      error: _error => {
        if (this.currentPath === path) {
          this.rawSvg = this.getFallbackSvg();
          this.ngZone.run(() => {
            this.processSvg();
            this.cdr.markForCheck();
          });
        }
      },
    });
  }

  private processSvg() {
    if (!this.rawSvg) {
      return;
    }

    let svg = this.rawSvg;
    const paint = this.paint();

    if (paint && OUTLINE_ICON.test(svg)) {
      svg = svg.replace(/<svg\b[^>]*>/, tag =>
        tag.replace(/stroke="currentColor"/, `stroke="${paint}"`)
      );
    } else if (paint) {
      svg = svg.replace(/<(path|rect|circle|polygon|ellipse|g)([^>]*)>/g, (_match, tag, attrs) => {
        const hasFill = /fill\s*=\s*["'](.*?)["']/.exec(attrs);
        if (hasFill) {
          const fillVal = hasFill[1].trim().toLowerCase();
          const normalizedFill = fillVal.replace(/\s+/g, '');
          if (
            normalizedFill === 'white' ||
            normalizedFill === '#ffffff' ||
            normalizedFill === '#fff' ||
            normalizedFill === 'rgb(255,255,255)' ||
            normalizedFill === 'rgba(255,255,255,1)'
          ) {
            return `<${tag}${attrs}>`;
          }
          return `<${tag}${attrs.replace(/fill\s*=\s*["'].*?["']/, `fill="${this.paint()}"`)}>`;
        } else {
          return `<${tag}${attrs} fill="${this.paint()}">`;
        }
      });
    }

    const svgOptions = this.svgOptions();
    if (svgOptions?.width || svgOptions?.height) {
      svg = svg.replace(/<svg([^>]*)>/, (_match, attrs) => {
        let updatedAttrs = attrs
          .replace(/\swidth\s*=\s*["'][^"']*["']/, '')
          .replace(/\sheight\s*=\s*["'][^"']*["']/, '');

        const svgOptionsValue = this.svgOptions();
        if (svgOptionsValue?.width && SAFE_LENGTH.test(String(svgOptionsValue.width))) {
          updatedAttrs += ` width="${svgOptionsValue.width}"`;
        }
        if (svgOptionsValue?.height && SAFE_LENGTH.test(String(svgOptionsValue.height))) {
          updatedAttrs += ` height="${svgOptionsValue.height}"`;
        }

        return `<svg${updatedAttrs}>`;
      });
    }

    this.sanitizedSvg = this.sanitizer.bypassSecurityTrustHtml(svg);
  }

  private getFallbackSvg(): string {
    return `
      <svg width="80" height="80" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="10" style="stroke: var(--dark-secondary, #4534E4)" stroke-width="2" fill="none">
          <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s" repeatCount="indefinite"/>
        </circle>
      </svg>
    `;
  }
}
