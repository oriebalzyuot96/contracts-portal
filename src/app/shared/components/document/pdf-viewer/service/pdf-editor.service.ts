import { Injectable, signal } from '@angular/core';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { BehaviorSubject, Subject } from 'rxjs';
import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

@Injectable({
  providedIn: 'root',
})
export class PdfViewerService {
  fieldSubject: Subject<string> = new Subject<string>();
  private numberOfPagesSubject: BehaviorSubject<number> = new BehaviorSubject<number>(0);
  createNewPdfViewerField: Subject<FieldInterfaceNew> = new Subject<FieldInterfaceNew>();
  deleteFields$: Subject<FieldInterfaceNew | any[]> = new Subject<FieldInterfaceNew | any[]>();
  updateFilledByFields$: Subject<FieldInterfaceNew> = new Subject<FieldInterfaceNew>();
  dataToAdd: FieldInterfaceNew[] | null = [];
  private currentPageSubject = new BehaviorSubject<number>(0); // Default value
  currentPage$ = this.currentPageSubject.asObservable(); // Observable to subscribe
  private showRecipientSubject = new BehaviorSubject<boolean>(true); // Default value
  showRecipient$ = this.showRecipientSubject.asObservable(); // Observable to subscribe
  private selectedFieldSubject = new BehaviorSubject<FieldInterfaceNew | null>(null);
  selectedField$ = this.selectedFieldSubject.asObservable();
  goToNextPreviousField$: Subject<'next' | 'prev'> = new Subject<'next' | 'prev'>();
  /**
   * Approval page → editor: turn a highlight of the signer's fields on or off. `all` marks every
   * field, `empty` the ones still to fill; nothing sent means `all`.
   */
  highlightSignerFields$ = new Subject<'all' | 'empty' | void>();
  /**
   * The document the approval viewer has open, for page pictures drawn beside it. Its owner is the
   * viewer: readers draw from it and never close it.
   */
  readonly shownDocument = signal<PDFDocumentProxy | null>(null);
  private readonly signerFieldsHighlightingSubject = new BehaviorSubject(false);
  readonly signerFieldsHighlighting$ = this.signerFieldsHighlightingSubject.asObservable();
  private readonly signerEmptyHighlightingSubject = new BehaviorSubject(false);
  readonly signerEmptyHighlighting$ = this.signerEmptyHighlightingSubject.asObservable();
  private pdfLoadingSubject = new BehaviorSubject<boolean>(true);
  pdfLoading$ = this.pdfLoadingSubject.asObservable();

  private readonly fieldBatchUpdateSubject = new BehaviorSubject<boolean>(false);
  readonly fieldBatchUpdate$ = this.fieldBatchUpdateSubject.asObservable();

  setCurrentPage(page: number) {
    this.currentPageSubject.next(page); // Emit new page value
  }
  setShowRecipient(show: boolean) {
    this.showRecipientSubject.next(show); // Emit new page value
  }

  get numberOfPages$() {
    return this.numberOfPagesSubject.asObservable();
  }

  setNumberOfPages(numberOfPages: number) {
    this.numberOfPagesSubject.next(numberOfPages);
  }

  getNumberOfPages(): number {
    return this.numberOfPagesSubject.getValue();
  }

  setSelectedField(field: FieldInterfaceNew) {
    this.selectedFieldSubject.next(field);
  }

  getSelectedField(): FieldInterfaceNew | null {
    return this.selectedFieldSubject.getValue();
  }

  setPdfLoading(isLoading: boolean) {
    this.pdfLoadingSubject.next(isLoading);
  }

  getPdfLoading(): boolean {
    return this.pdfLoadingSubject.getValue();
  }

  setFieldBatchUpdateLoading(loading: boolean): void {
    this.fieldBatchUpdateSubject.next(loading);
  }

  setSignerFieldsHighlighting(active: boolean): void {
    this.signerFieldsHighlightingSubject.next(active);
  }

  setSignerEmptyHighlighting(active: boolean): void {
    this.signerEmptyHighlightingSubject.next(active);
  }
}
