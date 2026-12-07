/**
 * Text to positioned glyphs: bidi levels split a line into runs, each run is cut into words (a word
 * with the spaces after it), and each word is mapped through cmap, given its Arabic forms,
 * substituted (GSUB) and positioned (GPOS). Words are cached, so measuring a growing line while
 * wrapping costs little. Glyph positions are absolute, in font units, from the line's start.
 * Contextual lookups and kerning do not reach across a space.
 */
import { ArabicForm } from '../../enums/fonts-arabic-form.enum';
import { AttachKind } from '../../enums/fonts-attach-kind.enum';
import { FeatureTag } from '../../enums/fonts-feature-tag.enum';
import { GlyphClass } from '../../enums/fonts-glyph-class.enum';
import { ScriptTag } from '../../enums/fonts-script-tag.enum';
import { TextDirection } from '../../enums/fonts-text-direction.enum';
import { isArabicScript, isCombiningMark, joiningForms, presentationForm } from './arabic';
import { LAM, LAM_ALEF } from '../../constants/fonts-2.constants';
import { mirror, paragraphLevel, reorder, resolveLevels } from './bidi';
import { FontLimitError } from './font-errors';
import { FONT_LIMITS } from '../../constants/fonts-3.constants';
import { layoutRun } from './glyph-layout';
import { LayoutEngine } from './layout-engine';
import type { FeatureMasks, FeatureStage, GlyphInfo, GlyphPosition } from '../../types/fonts-layout.types';
import type { SfntFont } from './sfnt';
import type { ShapedGlyph, ShapedLine, ShapedRun, ShapeOptions } from '../../types/fonts-shaper.types';

const ARABIC_STAGES: readonly FeatureStage[] = [
  { features: [FeatureTag.GlyphComposition, FeatureTag.Localized] },
  { features: [FeatureTag.Isolated] },
  { features: [FeatureTag.Final] },
  { features: [FeatureTag.Final2] },
  { features: [FeatureTag.Final3] },
  { features: [FeatureTag.Medial] },
  { features: [FeatureTag.Medial2] },
  { features: [FeatureTag.Initial] },
  { features: [FeatureTag.RequiredLigatures] },
  { features: [FeatureTag.RequiredContextualAlternates, FeatureTag.ContextualAlternates] },
];
const ARABIC_LIGATURES: FeatureStage = {
  features: [
    FeatureTag.StandardLigatures,
    FeatureTag.ContextualLigatures,
    FeatureTag.MarkPositioningViaSubstitution,
  ],
};
const ARABIC_MSET: FeatureStage = { features: [FeatureTag.MarkPositioningViaSubstitution] };
const LATIN_STAGES: readonly FeatureStage[] = [
  { features: [FeatureTag.GlyphComposition, FeatureTag.Localized] },
  { features: [FeatureTag.RequiredLigatures] },
];
const LATIN_LIGATURES: FeatureStage = {
  features: [
    FeatureTag.StandardLigatures,
    FeatureTag.ContextualLigatures,
    FeatureTag.ContextualAlternates,
    FeatureTag.RequiredContextualAlternates,
  ],
};
const LATIN_NO_LIGATURES: FeatureStage = {
  features: [FeatureTag.ContextualAlternates, FeatureTag.RequiredContextualAlternates],
};
const GPOS_FEATURES: readonly FeatureTag[] = [
  FeatureTag.Cursive,
  FeatureTag.MarkToBase,
  FeatureTag.MarkToMark,
  FeatureTag.Distances,
  FeatureTag.AboveBaseMarks,
  FeatureTag.BelowBaseMarks,
];

const GLOBAL_BIT = 0x10;
const FORM_MASKS: FeatureMasks = {
  [FeatureTag.Isolated]: ArabicForm.Isolated,
  [FeatureTag.Final]: ArabicForm.Final,
  [FeatureTag.Final2]: ArabicForm.Final,
  [FeatureTag.Final3]: ArabicForm.Final,
  [FeatureTag.Medial]: ArabicForm.Medial,
  [FeatureTag.Medial2]: ArabicForm.Medial,
  [FeatureTag.Initial]: ArabicForm.Initial,
};
const FORM_FEATURES = [
  FeatureTag.Isolated,
  FeatureTag.Final,
  FeatureTag.Medial,
  FeatureTag.Initial,
];
const ARABIC_SCRIPTS = [ScriptTag.Arabic];
const LATIN_SCRIPTS = [ScriptTag.Latin, ScriptTag.Default];
const SPACE = 0x20;
const CACHE_LIMIT = 4096;

/** Characters drawn with no glyph: formatting characters, controls and line separators. */
export function isDefaultIgnorable(cp: number): boolean {
  return (
    cp < 0x20 ||
    (cp >= 0x7f && cp <= 0x9f) ||
    cp === 0x00ad ||
    cp === 0x034f ||
    cp === 0x061c ||
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0x2028 && cp <= 0x202e) ||
    (cp >= 0x2060 && cp <= 0x206f) ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    cp === 0xfeff
  );
}

export class Shaper {
  readonly engine: LayoutEngine;
  readonly #gsubArabicForms: boolean;
  readonly #cache = new Map<string, ShapedRun>();

  constructor(readonly font: SfntFont) {
    this.engine = new LayoutEngine(font);
    const gsub = this.engine.gsub;
    this.#gsubArabicForms = !!gsub && gsub.featureLookups(ARABIC_SCRIPTS, FORM_FEATURES).size > 0;
  }

  /** Whether Arabic forms come from GSUB (false: Presentation Forms-B through cmap). */
  get usesGsubArabicForms(): boolean {
    return this.#gsubArabicForms;
  }

  /** Characters of the text the font has no glyph for (each once, in order); formatting characters are ignored. */
  missingCharacters(text: string): string[] {
    const missing = new Set<string>();
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      if (!isDefaultIgnorable(cp) && this.font.glyphForCodePoint(cp) === 0) missing.add(ch);
    }
    return [...missing];
  }

  /** P2-P3: the direction of the first strong character (left to right when there is none). */
  paragraphDirection(text: string): TextDirection {
    return paragraphLevel(Array.from(text, c => c.codePointAt(0)!)) === 1
      ? TextDirection.Rtl
      : TextDirection.Ltr;
  }

  shape(text: string, options: ShapeOptions = {}): ShapedLine {
    const cps = Array.from(text, c => c.codePointAt(0)!);
    if (cps.length > FONT_LIMITS.maxTextLength)
      throw new FontLimitError(
        `text of ${cps.length} characters exceeds ${FONT_LIMITS.maxTextLength}`
      );
    const { levels, paragraphLevel: base } = resolveLevels(
      cps,
      options.direction ?? TextDirection.Auto
    );
    const runStarts: number[] = [];
    const runLevels: number[] = [];
    for (let i = 0; i < cps.length; i++) {
      if (i === 0 || levels[i] !== levels[i - 1]) {
        runStarts.push(i);
        runLevels.push(levels[i]);
      }
    }
    const glyphs: ShapedGlyph[] = [];
    let pen = 0;
    for (const ri of reorder(runLevels)) {
      const start = runStarts[ri];
      const end = ri + 1 < runStarts.length ? runStarts[ri + 1] : cps.length;
      const shaped = this.#shapeRun(cps.slice(start, end), (runLevels[ri] & 1) === 1, options);
      for (const g of shaped.glyphs) glyphs.push({ ...g, x: g.x + pen });
      pen += shaped.advance;
    }
    return {
      glyphs,
      advance: pen,
      unitsPerEm: this.font.head.unitsPerEm,
      direction: base & 1 ? TextDirection.Rtl : TextDirection.Ltr,
    };
  }

  /** A bidi run: words shaped (or taken from the cache) one by one, laid out in the run's direction. */
  #shapeRun(cps: readonly number[], rtl: boolean, options: ShapeOptions): ShapedRun {
    const words: number[][] = [];
    for (let i = 0; i < cps.length; ) {
      let end = i;
      while (end < cps.length && cps[end] !== SPACE) end++;
      while (end < cps.length && cps[end] === SPACE) end++;
      words.push(cps.slice(i, end));
      i = end;
    }
    if (rtl) words.reverse();
    const glyphs: ShapedGlyph[] = [];
    let pen = 0;
    for (const word of words) {
      const shaped = this.#shapeWord(word, rtl, options);
      for (const g of shaped.glyphs) glyphs.push(pen ? { ...g, x: g.x + pen } : g);
      pen += shaped.advance;
    }
    return { glyphs, advance: pen };
  }

  #shapeWord(cps: number[], rtl: boolean, options: ShapeOptions): ShapedRun {
    const kerning = options.kerning ?? true;
    const ligatures = options.ligatures ?? true;
    const key = `${rtl ? 'r' : 'l'}${kerning ? 1 : 0}${ligatures ? 1 : 0}${String.fromCodePoint(...cps)}`;
    const cached = this.#cache.get(key);
    if (cached) {
      this.#cache.delete(key);
      this.#cache.set(key, cached);
      return cached;
    }
    const shaped = this.#shapeText(cps, rtl, kerning, ligatures);
    if (this.#cache.size >= CACHE_LIMIT) this.#cache.delete(this.#cache.keys().next().value!);
    if (cps.length <= 256) this.#cache.set(key, shaped);
    return shaped;
  }

  #shapeText(
    original: readonly number[],
    rtl: boolean,
    kerning: boolean,
    ligatures: boolean
  ): ShapedRun {
    const font = this.font;
    const cps = rtl ? original.map(mirror) : original;
    const arabic = cps.some(isArabicScript);
    const forms = arabic ? joiningForms(cps) : cps.map(() => ArabicForm.None);
    let buffer: GlyphInfo[] = [];
    const pending: number[] = [];
    for (let i = 0; i < cps.length; i++) {
      const cp = cps[i];
      let gid = font.glyphForCodePoint(cp);
      if (gid === 0 && isDefaultIgnorable(cp)) {
        if (buffer.length) buffer[buffer.length - 1].chars.push(i);
        else pending.push(i);
        continue;
      }
      if (arabic && !this.#gsubArabicForms && forms[i] !== ArabicForm.None) {
        const alt = font.glyphForCodePoint(presentationForm(cp, forms[i]));
        if (alt) gid = alt;
      }
      const glyphClass = this.engine.glyphClassOf(
        gid,
        isCombiningMark(cp) ? GlyphClass.Mark : GlyphClass.Base
      );
      buffer.push({
        gid,
        chars: [...pending.splice(0), i],
        mask: GLOBAL_BIT | forms[i],
        glyphClass,
        ligComponent: 0,
        ligComponents: 0,
      });
    }
    if (arabic && !this.#gsubArabicForms) buffer = this.#fallbackLamAlef(buffer, cps);

    const scripts = arabic ? ARABIC_SCRIPTS : LATIN_SCRIPTS;
    const stages = arabic
      ? [...ARABIC_STAGES, ligatures ? ARABIC_LIGATURES : ARABIC_MSET]
      : [...LATIN_STAGES, ligatures ? LATIN_LIGATURES : LATIN_NO_LIGATURES];
    buffer = this.engine.substitute(buffer, scripts, stages, FORM_MASKS);

    const positions: GlyphPosition[] = buffer.map(g => ({
      xAdvance: font.advance(g.gid),
      xOffset: 0,
      yOffset: 0,
      attachTo: -1,
      attachKind: AttachKind.None,
      attachDx: 0,
      attachDy: 0,
    }));
    this.engine.position(
      buffer,
      positions,
      scripts,
      kerning ? [...GPOS_FEATURES, FeatureTag.Kerning] : GPOS_FEATURES,
      rtl
    );
    for (let i = 0; i < buffer.length; i++)
      if (buffer[i].glyphClass === GlyphClass.Mark) positions[i].xAdvance = 0;
    return layoutRun(font, buffer, positions, original, rtl);
  }

  /** Lam followed by an alef variant (marks may sit between) becomes one presentation-form ligature. */
  #fallbackLamAlef(buffer: GlyphInfo[], cps: readonly number[]): GlyphInfo[] {
    const out: GlyphInfo[] = [];
    for (let i = 0; i < buffer.length; i++) {
      const g = buffer[i];
      if (cps[g.chars[g.chars.length - 1]] === LAM) {
        let j = i + 1;
        while (j < buffer.length && buffer[j].glyphClass === GlyphClass.Mark) j++;
        const pair = j < buffer.length ? LAM_ALEF.get(cps[buffer[j].chars[0]]) : undefined;
        const final = (g.mask & (ArabicForm.Medial | ArabicForm.Final)) !== 0;
        const gid = pair ? this.font.glyphForCodePoint(pair[final ? 1 : 0]) : 0;
        if (gid) {
          out.push({
            ...g,
            gid,
            chars: [...g.chars, ...buffer[j].chars],
            glyphClass: GlyphClass.Ligature,
            ligComponents: 2,
          });
          for (let k = i + 1; k < j; k++) out.push(buffer[k]);
          i = j;
          continue;
        }
      }
      out.push(g);
    }
    return out;
  }
}
