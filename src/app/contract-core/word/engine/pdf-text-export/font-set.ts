/**
 * The bundled faces of one export: read once per session, embedded into the document on first
 * use (subset on save, with CIDSet), and chosen per run by the characters each face can draw.
 */
import type { PdfDocument } from '@contract-core/pdf-library';
import type { TrueTypeFont } from '@contract-core/pdf-library/fonts/truetype';
import { BASE_FACES, fallbackFaces, faceFor, faceUrl, fontClassOf, isSlantedFace } from './font-map';
import { FontClass, FontFace } from './pdf-text-export.enum';
import type { FontLoader, FontUse } from './pdf-text-export.types';

const loaded = new Map<FontFace, Promise<Uint8Array>>();

/** Fetches a bundled face from the app's assets, once per session. */
export const fetchFace: FontLoader = face => {
  let bytes = loaded.get(face);
  if (!bytes) {
    bytes = fetch(new URL(faceUrl(face), document.baseURI).href).then(async r => {
      if (!r.ok) throw new Error(`font ${face} could not be loaded (${r.status})`);
      return new Uint8Array(await r.arrayBuffer());
    });
    bytes.catch(() => loaded.delete(face));
    loaded.set(face, bytes);
  }
  return bytes;
};

/** A run's font, and the characters it lacks (empty when it covers the run). */
export interface FacePick {
  font: TrueTypeFont;
  face: FontFace;
  missing: string[];
  /** The face is itself italic, so the run needs no synthetic slant. */
  slanted: boolean;
}

export class FontSet {
  readonly #fonts = new Map<FontFace, TrueTypeFont>();
  readonly #uses = new Map<string, FontUse>();
  readonly #picks = new Map<string, FacePick>();

  private constructor(
    private readonly pdf: PdfDocument,
    private readonly bytes: Map<FontFace, Uint8Array>,
    private readonly ttf: typeof TrueTypeFont
  ) {}

  /**
   * Reads the base faces, the faces asked for in `extra` and the TrueType module up front, so
   * drawing stays synchronous and a document only costs the font files it uses.
   */
  static async load(
    pdf: PdfDocument,
    loader: FontLoader,
    extra: Iterable<FontFace> = []
  ): Promise<FontSet> {
    const faces = [...new Set<FontFace>([...BASE_FACES, ...extra])];
    const [files, module] = await Promise.all([
      Promise.all(faces.map(face => loader(face))),
      import('@contract-core/pdf-library/fonts/truetype'),
    ]);
    return new FontSet(pdf, new Map(faces.map((face, i) => [face, files[i]])), module.TrueTypeFont);
  }

  font(face: FontFace): TrueTypeFont {
    let font = this.#fonts.get(face);
    if (!font) {
      font = this.ttf.embed(this.pdf, this.bytes.get(face)!, { cidSet: true });
      this.#fonts.set(face, font);
    }
    return font;
  }

  /**
   * The face for `text` in a document font: its mapped face when that has every character, else
   * the first fallback that does, else the face that lacks the fewest.
   */
  pick(family: string, bold: boolean, text: string, count = true, italic = false): FacePick {
    const cacheKey = `${family}|${bold}|${italic}|${text}`;
    let pick = this.#picks.get(cacheKey);
    if (!pick) {
      pick = this.#choose(faceFor(fontClassOf(family), bold, family, italic), text);
      if (this.#picks.size > 20_000) this.#picks.clear();
      this.#picks.set(cacheKey, pick);
    }
    if (!count) return pick;
    const key = `${family}|${pick.face}`;
    const use = this.#uses.get(key);
    if (use) use.runs++;
    else this.#uses.set(key, { family, face: pick.face, runs: 1 });
    return pick;
  }

  #choose(first: FontFace, text: string): FacePick {
    let best: FacePick | null = null;
    for (const face of fallbackFaces(first)) {
      if (!this.bytes.has(face)) continue;
      const font = this.font(face);
      const missing = font.missingCharacters(text);
      const slanted = isSlantedFace(face);
      if (!missing.length) return { font, face, missing, slanted };
      if (!best || missing.length < best.missing.length) best = { font, face, missing, slanted };
    }
    return best!;
  }

  /** A picture font (Wingdings, Symbol): its private-use code points mean nothing in another font. */
  static isPictureFont(family: string): boolean {
    return fontClassOf(family) === FontClass.Symbol;
  }

  /** Writes the subset of every embedded face; run after the last text is drawn. */
  finalize(): void {
    for (const font of this.#fonts.values()) font.finalize();
  }

  uses(): FontUse[] {
    return [...this.#uses.values()].sort((a, b) => b.runs - a.runs);
  }
}
