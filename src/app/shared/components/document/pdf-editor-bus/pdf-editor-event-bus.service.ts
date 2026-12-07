import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export const PDF_EDITOR_EVENTS = {
  PDF_ACTIVE_DOCUMENT_CHANGED: 'pdf-active-document-changed',
  NUMBER_OF_PAGES_CHANGED: 'numberOfPagesChanged',
  SAVE: 'save',
  ADD_FIELD: 'addField',
  ADD_MULTIPLE_FIELDS: 'addMultipleFields',
  SAVE_FIELD_IMMUTABLE: 'saveFieldImmutable',
  UPDATE_FIELD: 'updateField',
  /** Changes some properties of a placed field, by id, as one undo step: `{ id, change }`. */
  PATCH_FIELD: 'patchField',
  UPDATE_MULTIPLE_FIELD: 'updateMultipleField',
  DELETE_FIELD: 'deleteField',
  HIDE_THUMBNAIL: 'hideThumbnail',
  /** Scrolls the shown document to a zero-based page index. */
  GO_TO_PAGE: 'goToPage',
  FIELD_LOAD_COMPLETE: 'fieldLoadComplete',
  PAGE_LOAD_PROGRESS: 'pageLoadProgress',
  CLEAR_ALL_FIELDS: 'clearAllFields',
  /** Opens one of the editor's page tools from outside its toolbar, such as `'ocr'`. */
  OPEN_PAGE_TOOL: 'openPageTool',
  /** Signing: the signer pressed a field's edit button, so it opens its editor rather than filling. */
  APPROVAL_EDIT_FIELD: 'approvalEditField',
} as const;

export type PdfEditorEventName = (typeof PDF_EDITOR_EVENTS)[keyof typeof PDF_EDITOR_EVENTS];

@Injectable({ providedIn: 'root' })
export class PdfEditorEventBusService {
  private readonly subjects = new Map<string, Subject<unknown>>();

  private getSubject<T = unknown>(eventName: string): Subject<T> {
    let sub = this.subjects.get(eventName);
    if (!sub) {
      sub = new Subject<unknown>();
      this.subjects.set(eventName, sub);
    }
    return sub as Subject<T>;
  }

  emit<T = unknown>(eventName: string, detail?: T): void {
    this.getSubject(eventName).next(detail);
  }

  on<T = unknown>(eventName: string) {
    return this.getSubject<T>(eventName).asObservable();
  }
}
