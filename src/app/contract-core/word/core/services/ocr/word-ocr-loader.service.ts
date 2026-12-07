import { computed, DestroyableInjector, DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import type { OcrSourceKind } from '../../enums/ocr-source.enum';
import type { WordOcrService } from './word-ocr.service';

/**
 * Holds the editor's OCR session, whose code (the layout analyser, the chart and table detectors,
 * the PDF page reader) is fetched on the first OCR request instead of with the editor. The session
 * lives in a child of the editor's injector, so it shares the editor's services and goes with it.
 */
@Injectable()
export class WordOcrLoaderService {
  private readonly injector = inject(Injector);
  private child: DestroyableInjector | null = null;
  private loading: Promise<WordOcrService | null> | null = null;
  private destroyed = false;

  /** The OCR session once its code has arrived; null until the first request. */
  readonly service = signal<WordOcrService | null>(null);
  readonly isOpen = computed(() => this.service()?.isOpen() ?? false);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.child?.destroy();
      this.child = null;
      this.service.set(null);
    });
  }

  /** The loaded session. Only for code that runs while the OCR dialog is shown, which implies it loaded. */
  loaded(): WordOcrService {
    const service = this.service();
    if (!service) throw new Error('The OCR session is not loaded');
    return service;
  }

  /** Resolves to null when the editor closed while the code was on its way. */
  load(): Promise<WordOcrService | null> {
    this.loading ??= Promise.all([import('./word-ocr.service'), import('./word-ocr-shapes.service')]).then(
      ([{ WordOcrService: Service }, { WordOcrShapesService }]) => {
        if (this.destroyed) return null;
        this.child = Injector.create({ providers: [{ provide: Service }, { provide: WordOcrShapesService }], parent: this.injector });
        const service = this.child.get(Service);
        this.service.set(service);
        return service;
      },
      (err: unknown) => {
        this.loading = null;
        throw err;
      }
    );
    return this.loading;
  }

  async request(kind: OcrSourceKind): Promise<void> {
    await (await this.load())?.request(kind);
  }
}
