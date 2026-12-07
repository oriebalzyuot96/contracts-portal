/** What Edit PDF switches: the text editing session. */
export interface EditPdfSession {
  active(): boolean;
  pending(): number;
  start(): void;
  stop(): void;
}
