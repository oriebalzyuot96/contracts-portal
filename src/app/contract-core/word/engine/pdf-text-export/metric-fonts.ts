/**
 * The metric twins as the page's own fonts. Lines are broken with the width the browser measures
 * for the document's font; when that font is Arial on one computer and a stand-in on another, the
 * same contract breaks differently. Declaring Arimo, Tinos, Cousine, Carlito and Caladea under the
 * Office names makes the browser measure, and the PDF draw, with the same glyph widths everywhere.
 */
import { faceFor, faceUrl, fontClassOf, officeFace, officeFaceInfo, primaryFamily } from './font-map';
import type { FontFace as BundledFace } from './pdf-text-export.enum';
import type { FontSpec, Page } from '../layout';

const registered = new Set<BundledFace>();

/** The fonts every text piece and line number of the pages is set in. */
export function* fontsOf(pages: readonly Page[]): Generator<FontSpec> {
  for (const page of pages)
    for (const d of page.draws) {
      if (d.t === 'line') for (const seg of d.line.segs) yield seg.font;
      else if ('font' in d && d.font) yield d.font as FontSpec;
    }
}

/**
 * Declares the faces under the Office names they stand in for and waits until they are usable.
 * Returns true when a face was added, so measurements made before it must be taken again.
 */
export async function registerMetricFonts(
  faces: readonly BundledFace[],
  load: (face: BundledFace) => Promise<ArrayBuffer> = fetchBuffer
): Promise<boolean> {
  const set: FontFaceSet | undefined =
    typeof document === 'undefined' || typeof FontFace === 'undefined' ? undefined : document.fonts;
  if (!set) return false;
  const fresh = faces.filter(face => !registered.has(face) && officeFaceInfo(face));
  if (!fresh.length) return false;
  await Promise.all(
    fresh.map(async face => {
      const info = officeFaceInfo(face)!;
      const data = await load(face);
      for (const name of info.names) {
        const added = new FontFace(name, data, {
          weight: info.bold ? '700' : '400',
          style: info.italic ? 'italic' : 'normal',
        });
        await added.load();
        set.add(added);
      }
      registered.add(face);
    })
  );
  return true;
}

async function fetchBuffer(face: BundledFace): Promise<ArrayBuffer> {
  const response = await fetch(new URL(faceUrl(face), document.baseURI).href);
  if (!response.ok) throw new Error(`Font ${face} could not be read`);
  return response.arrayBuffer();
}

/**
 * Declares, under the name of each document font that has no metric twin, the bundled face the PDF
 * draws it with, so the lines are measured with the glyphs that end up on the page: measured in the
 * computer's own copy of the font and drawn in a wider stand-in, every line would be squeezed to fit.
 * A font with a twin gets the face that draws its Arabic, for Arabic letters only: the twins have
 * none, and a line measured without them is too short for the marks of the taller Arabic face.
 * Returns a function that takes the declarations back out (the editor shows the real fonts), or
 * null when nothing was declared.
 */
const ARABIC_RANGE = 'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF';

export async function registerStandIns(
  fonts: Iterable<{ family: string; bold: boolean; italic: boolean }>,
  load: (face: BundledFace) => Promise<ArrayBuffer> = fetchBuffer
): Promise<(() => void) | null> {
  const set: FontFaceSet | undefined =
    typeof document === 'undefined' || typeof FontFace === 'undefined' ? undefined : document.fonts;
  if (!set) return null;
  const wanted = new Map<string, { family: string; bold: boolean; face: BundledFace; arabicOnly: boolean }>();
  for (const font of fonts) {
    const family = primaryFamily(font.family);
    if (!family) continue;
    const arabicOnly = !!officeFace(family, font.bold, font.italic);
    const face = faceFor(fontClassOf(family), font.bold);
    wanted.set(`${family}|${font.bold}`, { family, bold: font.bold, face, arabicOnly });
  }
  if (!wanted.size) return null;
  const data = new Map<BundledFace, Promise<ArrayBuffer>>();
  const added: FontFace[] = [];
  await Promise.all(
    [...wanted.values()].map(async ({ family, bold, face, arabicOnly }) => {
      if (!data.has(face)) data.set(face, load(face));
      const declared = new FontFace(family, await data.get(face)!, {
        weight: bold ? '700' : '400',
        ...(arabicOnly ? { unicodeRange: ARABIC_RANGE } : {}),
      });
      await declared.load();
      set.add(declared);
      added.push(declared);
    })
  );
  return () => added.forEach(face => set.delete(face));
}
