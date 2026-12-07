import { InjectionToken } from '@angular/core';
import type { TextFontLoader } from '../../types/text-replace.types';

const FONTS_PATH = 'assets/fonts/contract-studio';

/** Loads the embeddable font files edited text is written in, each once per session. */
export const TEXT_FONT_LOADER = new InjectionToken<TextFontLoader>('TEXT_FONT_LOADER', {
  providedIn: 'root',
  factory: () => {
    const loaded = new Map<string, Promise<Uint8Array>>();
    return file => {
      let pending = loaded.get(file);
      if (!pending) {
        pending = Promise.resolve()
          .then(() => fetch(`${FONTS_PATH}/${file}.ttf`))
          .then(response => {
            if (!response.ok) throw new Error(`font ${file}: ${response.status}`);
            return response.arrayBuffer();
          })
          .then(buffer => new Uint8Array(buffer));
        pending.catch(() => loaded.delete(file));
        loaded.set(file, pending);
      }
      return pending;
    };
  },
});
