/** A part of the document to read: a range of one paragraph, or text of its own. */
export type ReadPart = { pid: number; from: number; to: number } | { text: string };
