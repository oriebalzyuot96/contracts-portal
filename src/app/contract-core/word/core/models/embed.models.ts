/** A document handed to the editor by the page that embeds it: base64 (or a data: URL), bytes or a file. */
export type WordDocumentSource = string | Uint8Array | ArrayBuffer | Blob;

/** Why an embedded document could not be opened: the message the editor showed, and the error itself. */
export interface WordEditorLoadError {
  message: string;
  cause: unknown;
}

/**
 * Real-time co-editing: the socket address of the document's room (wss://…/ws/collaboration?room=…)
 * and the name others see. Everyone who opens the same room edits the same document.
 */
export interface WordCollaboration {
  url: string;
  name: string;
}
