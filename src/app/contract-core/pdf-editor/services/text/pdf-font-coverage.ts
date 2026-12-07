import { signal } from '@angular/core';
import { Shaper, parseFont } from '@contract-core/pdf-library/fonts/truetype';
import type { TextFontFile } from '../../enums/text-replace-text-font-file.enum';
import type { TextFontLoader } from '../../types/text-replace.types';

/**
 * Which letters each embedded font can draw, read from the font files the first time a font is
 * asked about. Reading `missing` inside a computed re-runs it once the font has loaded.
 */
export class FontCoverageCache {
  private readonly shapers = new Map<TextFontFile, Shaper>();
  private readonly loading = new Set<TextFontFile>();
  private readonly loaded = signal(0);

  constructor(private readonly load: TextFontLoader) {}

  /** Characters of `text` the font has no glyph for; null until the font has loaded. */
  readonly missing = (file: TextFontFile, text: string): readonly string[] | null => {
    this.loaded();
    const shaper = this.shapers.get(file);
    if (!shaper) {
      this.warm(file);
      return null;
    }
    return shaper.missingCharacters(text);
  };

  /** Loads and reads the font in the background. */
  warm(file: TextFontFile): void {
    if (this.shapers.has(file) || this.loading.has(file)) return;
    this.loading.add(file);
    this.load(file)
      .then(bytes => {
        this.shapers.set(file, new Shaper(parseFont(bytes)));
        this.loaded.update(n => n + 1);
      })
      .catch(() => undefined)
      .finally(() => this.loading.delete(file));
  }
}
