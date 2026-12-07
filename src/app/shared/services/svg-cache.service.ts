import { Injectable } from '@angular/core';
import { Observable, of, from } from 'rxjs';
import { shareReplay, tap, catchError, map } from 'rxjs/operators';
import { sanitizeSvg } from '../security/sanitize-svg';
import { loadSvgBundle, SVG_BUNDLE_FOLDER } from './svg-bundle';

/** An icon file drawn in place of another, at the size the original file declared. */
export interface SvgAlias {
  path: string;
  size: number;
}


@Injectable({ providedIn: 'root' })
export class SvgCacheService {
  private readonly stringCache = new Map<string, string>();
  private readonly requestCache = new Map<string, Observable<string>>();
  private aliases: ReadonlyMap<string, SvgAlias> | null = null;
  private aliasScope: string | null = null;

  /**
   * Swaps icon files for others while a screen with its own icon set is shown; null restores the
   * originals. Keys are asset paths without the leading slash. Icons already drawn keep their file.
   * With `within`, only icons drawn inside an element matching that selector are swapped.
   */
  useAliases(aliases: ReadonlyMap<string, SvgAlias> | null, within: string | null = null): void {
    this.aliases = aliases;
    this.aliasScope = aliases ? within : null;
  }

  /** `host` is the element the icon is drawn in, checked against the alias scope. */
  getSvg(requested: string, host?: Element): Observable<string> {
    const inScope = !this.aliasScope || !!host?.closest(this.aliasScope);
    const alias = inScope ? this.aliases?.get(requested.trim().replace(/^\//, '')) : undefined;
    return alias ? this.load(alias.path, alias.size) : this.load(requested);
  }

  private load(url: string, size?: number): Observable<string> {
    if (size) {
      return this.load(url).pipe(map(svg => withSize(svg, size)));
    }
    if (this.stringCache.has(url)) {
      return of(this.stringCache.get(url)!);
    }

    if (this.requestCache.has(url)) {
      return this.requestCache.get(url)!;
    }

    const normalizedUrl = this.normalizeAssetUrl(url);
    const request$ = from(this.fetchSvg(normalizedUrl)).pipe(
      tap(svg => {
        this.stringCache.set(url, svg);
        this.requestCache.delete(url);
      }),
      catchError(err => {
        this.requestCache.delete(url);
        throw err;
      }),
      shareReplay(1)
    );

    this.requestCache.set(url, request$);
    return request$;
  }

  private async fetchSvg(url: string): Promise<string> {
    const path = url.startsWith(window.location.origin) ? url.slice(window.location.origin.length) : url;
    // A path the bundle lacks, or a bundle that fails to load, falls back to its own request.
    if (path.startsWith(SVG_BUNDLE_FOLDER)) {
      const bundled = (await loadSvgBundle())?.[decodeURI(path.split('?')[0])];
      const svg = bundled ? sanitizeSvg(bundled) : null;
      if (svg) return svg;
    }
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
    });

    if (!response.ok) {
      throw new Error(`SVG fetch failed: ${response.status} ${url}`);
    }

    const svg = sanitizeSvg(await response.text());
    if (!svg) {
      throw new Error(`SVG rejected: ${url}`);
    }
    return svg;
  }

  private normalizeAssetUrl(url: string): string {
    const trimmed = url.trim();
    if (trimmed.startsWith('/')) {
      return `${window.location.origin}${trimmed}`;
    }
    if (trimmed.startsWith('assets/')) {
      return `${window.location.origin}/${trimmed}`;
    }
    return trimmed;
  }

  clearCache(): void {
    this.stringCache.clear();
    this.requestCache.clear();
  }
}

function withSize(svg: string, size: number): string {
  return svg.replace(/<svg\b[^>]*>/, tag =>
    tag
      .replace(/\s(width|height)="[^"]*"/g, '')
      .replace('<svg', `<svg width="${size}" height="${size}"`)
  );
}
