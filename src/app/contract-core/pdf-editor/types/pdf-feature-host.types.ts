import type { Signal } from '@angular/core';
import type { SignatureBreakAnswer } from '../enums/editor-port-signature-break-answer.enum';

export interface PdfPageSize {
  readonly width: number;
  readonly height: number;
}

export interface PdfPageArea {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A run of page text with its box in shown-page points (top-left origin), as pdf.js reports it. */
export interface FallbackTextRun {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * What the PDF library features need from the editor around them. Pages are 0-based. The editor
 * provides one implementation (see `createPdfFeatureHost`); specs provide a fake.
 */
export interface PdfFeatureHost {
  readonly lang: Signal<string>;
  readonly pagesCount: Signal<number>;
  readonly currentPage: Signal<number>;
  /** The open file's name without its extension; empty when the screen does not know it. */
  readonly fileName: Signal<string>;
  /** The document can be changed here (not viewing, signing or reviewing). */
  readonly canEdit: Signal<boolean>;
  /** A replaced document stays in the editor's version history, so a change can be taken back. */
  readonly keepsHistory: Signal<boolean>;
  /** Changes whenever the pages are drawn again (zoom, scroll, a new document). */
  readonly viewRevision: Signal<number>;
  /** Changes whenever another document, or a rewritten copy of it, is shown (even with as many pages). */
  readonly documentRevision: Signal<number>;
  /** The open document's bytes; a fresh copy the caller may keep or transfer. */
  documentBytes(): Promise<Uint8Array | null>;
  /** The shown size of a page in PDF points. */
  pageSize(pageIndex: number): PdfPageSize | null;
  /** The element a page is drawn in, when it is in the DOM. */
  pageElement(pageIndex: number): HTMLElement | null;
  goToPage(pageIndex: number): void;
  /** Scrolls an area of a page into view; the area is in PDF points from the page's top-left. */
  revealArea(pageIndex: number, area: PdfPageArea): void;
  /** Swaps the open document for `bytes`; resolves false when the screen refuses or fails. */
  replaceDocument(bytes: Uint8Array, noticeKey: string): Promise<boolean>;
  /**
   * Asks before a change that invalidates the open file's signatures; resolves at once with
   * `NotSigned` when nothing is known to be signed. Only `Agreed` permits breaking them.
   */
  confirmSignatureBreak(): Promise<SignatureBreakAnswer>;
  /** Hands a file to the person (a download). */
  saveFile(bytes: Uint8Array, fileName: string): void;
  /** The viewer's own text of a page, for pages the library cannot read. */
  fallbackPageText(pageIndex: number): Promise<readonly FallbackTextRun[]>;
}

/** The parts of the editor the host is built from, narrowed to what it uses. */
export interface PdfFeatureHostSources {
  readonly lang: Signal<string>;
  readonly pagesCount: Signal<number>;
  readonly currentPage: Signal<number>;
  readonly zoomPercent: Signal<number | null>;
  readonly documentRevision: Signal<number>;
  readonly fileName: Signal<string>;
  readonly isView: Signal<boolean>;
  readonly pageEditsOffered: Signal<boolean>;
  readonly versionHistory: Signal<boolean>;
  shownPdfBytes(): Promise<Uint8Array> | null;
  pageSize(pageIndex: number): PdfPageSize | null;
  pageElement(pageIndex: number): HTMLElement | null;
  goToPage(pageIndex: number): void;
  revealRect(pageIndex: number, rect: PdfPageArea): void;
  pageTextRuns(pageIndex: number): Promise<readonly FallbackTextRun[]>;
  replaceDocument(bytes: Uint8Array, noticeKey: string): Promise<boolean>;
  confirmSignatureBreak(): Promise<SignatureBreakAnswer>;
}
