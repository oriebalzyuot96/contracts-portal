import type { Signal } from '@angular/core';
import type { RedactionCheck } from '../enums/redaction-check.enum';
import type { RedactionFailure } from '../enums/redaction-failure.enum';

/** A box in shown-page points: origin at the page's top-left corner, rotation applied. */
export interface ViewRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One redaction box drawn in the editor. Pages are 0-based. */
export interface RedactionBox {
  readonly id: string;
  readonly page: number;
  readonly rect: ViewRect;
}

/** A box in the review list, with the text it will remove. */
export interface RedactionReviewItem extends RedactionBox {
  /** The text found under the box; empty when it covers only pictures or nothing. */
  readonly text: string;
}

export interface RedactionBoxCheck {
  readonly id: string;
  readonly page: number;
  readonly outcome: RedactionCheck;
  /** Text still readable under the box after redaction; empty when clean. */
  readonly leftover: string;
}

export interface RedactionSummary {
  readonly boxes: number;
  readonly pages: number;
  readonly charactersRemoved: number;
  readonly imagesRemoved: number;
  readonly imagesBlanked: number;
  readonly annotationsRemoved: number;
  /** Partly covered pictures removed whole because they could not be cut. */
  readonly imagesRemovedWhole: number;
}

export interface RedactionOutcome {
  /** The redacted file, fully rewritten. */
  readonly bytes: Uint8Array;
  readonly checks: readonly RedactionBoxCheck[];
  readonly summary: RedactionSummary;
}

export interface RedactionResult {
  readonly summary: RedactionSummary | null;
  readonly checks: readonly RedactionBoxCheck[];
  readonly failure: RedactionFailure | null;
}

/** What the redaction flow needs from the editor around it. */
export interface RedactionHost {
  /** The redaction boxes drawn and not yet applied. */
  readonly boxes: Signal<readonly RedactionBox[]>;
  /** The bytes of the document on screen. */
  documentBytes(): Promise<Uint8Array | null>;
  /** Removes a box through the editor's history, so undo brings it back. */
  removeBox(id: string): void;
  /** Scrolls a box into view and selects it. */
  revealBox(id: string): void;
  /** Shows the redacted file in place of the open one; resolves false when the editor refused. */
  replaceDocument(bytes: Uint8Array): Promise<boolean>;
  /** Drops the applied boxes (they are now part of the file) and applies the editor's other pending edits. */
  finish(ids: readonly string[]): Promise<void>;
  /** Asked before the rewrite; resolves false to stop (the file is signed and the person declined). */
  confirmRewrite?(): Promise<boolean>;
  /** Forgets every undo step and earlier version, so the removed content cannot be brought back. */
  clearHistoryBeforeRedaction(): void;
}

/** Rewrites the file without what is under the boxes, and reads text under boxes. */
export interface RedactionEngine {
  apply(bytes: Uint8Array, boxes: readonly RedactionBox[]): Promise<RedactionOutcome>;
  preview(bytes: Uint8Array, boxes: readonly RedactionBox[]): Promise<RedactionReviewItem[]>;
  /** How many partly covered pictures would be removed whole; omitted when it cannot be told. */
  wholePictures?(bytes: Uint8Array, boxes: readonly RedactionBox[]): Promise<number>;
}

/** The parts of the editor's text tools the redaction flow uses. */
export interface RedactionTextTools {
  readonly boxes: Signal<
    readonly {
      readonly id: string;
      readonly page: number;
      readonly rect: ViewRect;
      readonly kind?: string;
    }[]
  >;
  readonly selectedId: { set(id: string | null): void };
  readonly pending: Signal<number>;
  remove(id: string): void;
  apply(): Promise<boolean>;
}

export interface RedactionEditorPorts {
  readonly text: RedactionTextTools;
  /** The bytes of the document on screen. */
  documentBytes(): Promise<Uint8Array | null> | null;
  goToPage(pageIndex: number): void;
  /** Replaces the whole document through the editor's page-edit path. */
  replaceDocument(
    edit: { readonly kind: 'replace'; readonly bytes: Uint8Array; readonly label: string },
    confirmed: boolean
  ): Promise<boolean>;
  /** Asked before the rewrite when the file is signed. */
  confirmRewrite?(): Promise<boolean>;
  /** Drops the undo history and the earlier versions, which still hold the unredacted pages. */
  clearHistory?(): void;
}
