/** Maps relationship ids of the part being parsed to loaded media URLs. */
export interface ParseContext {
  media: Map<string, string | null>;
  noteCount: { n: number };
}
