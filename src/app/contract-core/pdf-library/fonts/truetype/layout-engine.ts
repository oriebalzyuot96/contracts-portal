/**
 * Applies GSUB and GPOS lookups to a glyph buffer kept in logical order. Supported: GSUB types 1-8
 * and GPOS types 1-9 (single, pair, cursive, mark-to-base, mark-to-ligature, mark-to-mark,
 * contextual and chained contextual, extension). Every loop is bounded by the buffer size or by
 * {@link FONT_LIMITS}.
 */
import { GlyphClass } from '../../enums/fonts-glyph-class.enum';
import type { FeatureTag } from '../../enums/fonts-feature-tag.enum';
import type { ScriptTag } from '../../enums/fonts-script-tag.enum';
import { TableTag } from '../../enums/fonts-table-tag.enum';
import { GposRun } from './gpos-run';
import { GsubRun } from './gsub-run';
import { Gdef, LayoutTable } from './layout-common';
import type { FeatureMasks, FeatureStage, GlyphInfo, GlyphPosition } from '../../types/fonts-layout.types';
import type { SfntFont } from './sfnt';
import { ALL_MASK } from '../../constants/fonts-4.constants';
/** GSUB, GPOS and GDEF of a font, read lazily and shared by all runs. */
export class LayoutEngine {
  readonly gsub: LayoutTable | undefined;
  readonly gpos: LayoutTable | undefined;
  readonly gdef: Gdef | undefined;

  constructor(readonly font: SfntFont) {
    this.gsub = this.#tryTable(TableTag.Gsub, 7);
    this.gpos = this.#tryTable(TableTag.Gpos, 9);
    const gdef = font.table(TableTag.Gdef);
    this.gdef = gdef && gdef.length >= 12 ? new Gdef(gdef) : undefined;
  }

  #tryTable(tag: TableTag, extensionType: number): LayoutTable | undefined {
    const r = this.font.table(tag);
    if (!r || r.length < 10) return undefined;
    return new LayoutTable(r, extensionType);
  }

  glyphClassOf(gid: number, fallback: GlyphClass): GlyphClass {
    if (!this.gdef) return fallback;
    const c = this.gdef.glyphClass(gid);
    return c === GlyphClass.Unknown ? fallback : c;
  }

  substitute(
    buffer: GlyphInfo[],
    scripts: readonly ScriptTag[],
    stages: readonly FeatureStage[],
    masks: FeatureMasks
  ): GlyphInfo[] {
    if (!this.gsub) return buffer;
    const run = new GsubRun(this, this.gsub, buffer);
    for (const stage of stages) {
      const lookups = this.gsub.featureLookups(scripts, stage.features);
      for (const [index, mask] of mergeLookups(lookups, masks)) run.applyLookup(index, mask);
    }
    return run.buffer;
  }

  position(
    buffer: GlyphInfo[],
    positions: GlyphPosition[],
    scripts: readonly ScriptTag[],
    features: readonly FeatureTag[],
    rtl: boolean
  ): void {
    if (!this.gpos) return;
    const run = new GposRun(this, this.gpos, buffer, positions, rtl);
    const lookups = this.gpos.featureLookups(scripts, features);
    for (const [index] of mergeLookups(lookups, {})) run.applyLookup(index, ALL_MASK);
  }
}

function mergeLookups(lookups: Map<FeatureTag, number[]>, masks: FeatureMasks): [number, number][] {
  const merged = new Map<number, number>();
  for (const [feature, list] of lookups) {
    const mask = masks[feature] ?? ALL_MASK;
    for (const index of list) merged.set(index, (merged.get(index) ?? 0) | mask);
  }
  return [...merged].sort((a, b) => a[0] - b[0]);
}
