import { PDF_LIMITS } from './limits.constants';

/**
 * Ceilings for content streams, on top of {@link PDF_LIMITS}. Crossing one stops the work with a
 * warning (extraction) or a {@link PdfLimitError} (redaction, which must not silently skip content).
 */
export const CONTENT_LIMITS = {
  /** Operands kept before one operator; extra ones are dropped (a hostile stream can push millions). */
  maxOperands: 4096,
  /** Arrays and dictionaries nested inside an operand. */
  maxOperandNesting: Math.min(64, PDF_LIMITS.maxNesting),
  /** Graphics states saved with `q` and not yet restored. */
  maxGraphicsStateDepth: 1024,
  /** Form XObjects drawn inside one another. */
  maxFormDepth: 24,
  /** Operators interpreted for one page, forms included. */
  maxOperations: 5_000_000,
  /** Glyphs collected for one page. */
  maxGlyphs: 250_000,
  /** Decoded bytes of one content stream (the page's streams together count as one). */
  maxContentBytes: PDF_LIMITS.maxDecodedStreamBytes,
  /** Samples decoded to blank part of an image. */
  maxImagePixels: 64 * 1024 * 1024,
} as const;
