import type { DocTheme } from './doc-theme';
import { DocxDocument } from './document';
import { Editor } from './editor';
import { applyCustomSpacing, applyStyleSet, STYLE_SETS, type ParagraphSpacing, type StyleSet } from './style-sets';

/** What Design > Set as Default keeps for new blank documents; a null part keeps the built-in look. */
export interface DesignLook {
  theme: DocTheme | null;
  styleSet: string | null;
  spacing: ParagraphSpacing | null;
}

/**
 * A copy of a package with the theme, style set and paragraph spacing of a look written into its
 * theme and styles parts, so the document opens with them and with no undo history behind them.
 */
export async function withDesignLook(data: Uint8Array, look: DesignLook): Promise<Uint8Array> {
  const set = STYLE_SETS.find(s => s === look.styleSet) as StyleSet | undefined;
  if (!look.theme && !set && !look.spacing) return data;
  const doc = await DocxDocument.open(data);
  const ed = new Editor(doc);
  if (look.theme) ed.applyTheme({ name: look.theme.name || undefined, colors: look.theme.colors, fonts: look.theme.fonts });
  if (set) applyStyleSet(ed, set);
  if (look.spacing) applyCustomSpacing(ed, look.spacing);
  return new Uint8Array(await (await doc.save()).arrayBuffer());
}
