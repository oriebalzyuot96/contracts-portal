import { type PdfResolver } from '../objects';

/** Operands never hold references, so lookups return what they are given. */
export const DIRECT: PdfResolver = { lookup: object => object };
