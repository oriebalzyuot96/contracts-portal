import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { StampFont } from '../../../../enums/page-stamps-stamp-font.enum';

const FONTS_PATH = 'assets/fonts/contract-studio';

/** Loads the embeddable (OFL) font files stamps are written in, each once. */
@Injectable({ providedIn: 'root' })
export class StampFontsService {
  private readonly http = inject(HttpClient);
  private readonly loaded = new Map<StampFont, Promise<Uint8Array>>();

  load(font: StampFont): Promise<Uint8Array> {
    let pending = this.loaded.get(font);
    if (!pending) {
      pending = firstValueFrom(
        this.http.get(`${FONTS_PATH}/${font}.ttf`, { responseType: 'arraybuffer' })
      ).then(buffer => new Uint8Array(buffer));
      pending.catch(() => this.loaded.delete(font));
      this.loaded.set(font, pending);
    }
    return pending;
  }
}
