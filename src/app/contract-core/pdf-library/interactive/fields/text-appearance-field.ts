/**
 * Base of fields whose appearance shows text (text fields, combo and list boxes): choosing a
 * font that has the value's glyphs, and the warning path when none has.
 */
import type { PdfRef } from '../../objects';
import type { AppearanceOptions } from '../../types/interactive-acroform.types';
import { appearanceFontFor, EmbeddedFont, resolveAppearanceFont } from '../appearance-fonts';
import type { AppearanceFont, DefaultAppearance } from '../../types/interactive-appearance.types';
import { widgetGeometry } from '../appearance';
import { buildBlankAppearance } from '../widget-appearances';
import { PdfField, type PdfWidget } from './field';
import type { FontChoice } from '../../models/interactive-font-choice.model';
export abstract class TextAppearanceField extends PdfField {
  /**
   * The /DA font when it has every glyph of the text; else the caller's font, else the form's
   * fallback font. A font other than the /DA one is added to /DR and written into the field's
   * /DA, so a viewer that regenerates the appearance draws the value with it too.
   */
  protected chooseFont(text: string, options: AppearanceOptions | undefined): FontChoice {
    const da = this.defaultAppearance();
    const drawable = text.replace(/\r|\n/g, '');
    const form = this.form;
    const fallback = form.fallbackFont;
    if (fallback && da.fontName === fallback.name) {
      const font = new EmbeddedFont(fallback.name, fallback.font);
      if (font.canEncode(drawable)) return { da, font };
    }
    const resolution = resolveAppearanceFont(
      form.doc.context,
      form.defaultResources(false),
      da.fontName ?? 'Helv',
      () => form.defaultResources(true)!
    );
    if (resolution.font?.canEncode(drawable)) return { da, font: resolution.font };
    const caller = options?.font;
    if (caller && appearanceFontFor('F', caller).canEncode(drawable)) {
      return this.#switchTo(da, appearanceFontFor(form.registerResourceFont(caller), caller));
    }
    if (fallback) {
      const font = new EmbeddedFont(fallback.name, fallback.font);
      if (font.canEncode(drawable)) return this.#switchTo(da, font);
    }
    const reason = resolution.font
      ? `The font /${resolution.font.resourceName} has no glyphs for some characters of the value`
      : resolution.reason;
    return { da, reason };
  }

  override updateAppearances(_options?: AppearanceOptions): boolean {
    return true;
  }

  #switchTo(da: DefaultAppearance, font: AppearanceFont): FontChoice {
    const switched = { ...da, fontName: font.resourceName };
    this.setDefaultAppearance(switched);
    return { da: switched, font };
  }

  protected applyAppearance(
    text: string,
    options: AppearanceOptions | undefined,
    draw: (da: DefaultAppearance, font: AppearanceFont, widget: PdfWidget) => PdfRef | undefined
  ): boolean {
    const { da, font, reason } = this.chooseFont(text, options);
    const context = this.form.doc.context;
    for (const widget of this.widgets) {
      const geometry = widgetGeometry(context, widget.dict);
      if (!geometry) continue;
      const ref = font ? draw(da, font, widget) : buildBlankAppearance(context, geometry);
      if (ref) widget.dict.set('AP', context.obj({ N: ref }));
    }
    font?.finalize?.();
    if (!font) {
      this.form.setNeedAppearances(true);
      this.form.warn(this.name, `${reason}; NeedAppearances is set so the viewer draws the value`);
      return false;
    }
    return true;
  }
}
