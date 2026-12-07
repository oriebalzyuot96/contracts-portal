import { computed, inject, Injectable, signal } from '@angular/core';
import { StorageKey } from '../../enums/storage-key.enum';
import { ThumbnailStyle } from '../../enums/thumbnail-style.enum';
import { EditorFeaturesService } from '../editor-features/editor-features.service';
import { StorageService } from '../storage/storage.service';

/** Which thumbnails the person picked; it only applies while the environment offers the choice. */
@Injectable()
export class ThumbnailStyleService {
  private readonly features = inject(EditorFeaturesService);
  private readonly storage = inject(StorageService);
  readonly style = signal(this.read());
  readonly switchShown = computed(() => this.features.thumbnailStyles());
  readonly modern = computed(() => this.switchShown() && this.style() === ThumbnailStyle.Modern);

  choose(style: ThumbnailStyle): void {
    this.style.set(style);
    this.storage.writeText(StorageKey.ThumbnailStyle, style);
  }

  private read(): ThumbnailStyle {
    return this.storage.readText(StorageKey.ThumbnailStyle) === ThumbnailStyle.Modern
      ? ThumbnailStyle.Modern
      : ThumbnailStyle.Classic;
  }
}
