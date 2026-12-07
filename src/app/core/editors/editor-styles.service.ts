import { DOCUMENT, inject, Injectable } from '@angular/core';

const BUNDLE_HREF = 'editor-globals.css';

/**
 * Adds the editors' global stylesheet (built as the non-injected `editor-globals` bundle) the first
 * time an editor opens, so pages without an editor never download it.
 */
@Injectable({ providedIn: 'root' })
export class EditorStylesService {
  private readonly document = inject(DOCUMENT);
  private loading: Promise<void> | null = null;

  ensure(): Promise<void> {
    this.loading ??= new Promise<void>(resolve => {
      const link = this.document.createElement('link');
      link.rel = 'stylesheet';
      link.href = BUNDLE_HREF;
      link.dataset['editorGlobals'] = '';
      link.onload = () => resolve();
      link.onerror = () => resolve();
      this.document.head.appendChild(link);
    });
    return this.loading;
  }
}
