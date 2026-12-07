import { Block, Inline, Paragraph } from './model';
import { parseRunForInsert } from './parser';
import { parseXml, R_NS, W_NS } from './xml';

const VML = 'urn:schemas-microsoft-com:vml';
const OFFICE = 'urn:schemas-microsoft-com:office:office';
const WORD10 = 'urn:schemas-microsoft-com:office:word';
/** Word marks its own watermark shapes with these id prefixes; other WordArt in a header is left alone. */
export const WATERMARK_ID = 'PowerPlusWaterMarkObject';
export const PICTURE_WATERMARK_ID = 'WordPictureWatermark';
/** Word's Washout: the picture's gain and black level, as Word writes them (16.16 fixed point). */
const WASHOUT = 'gain="19661f" blacklevel="22938f"';
/** Word's own box for a one-word text watermark is 412 x 137 pt. */
const TEXT_WIDTH = 412;
const TEXT_HEIGHT = 137;

export interface TextWatermark {
  kind: 'text';
  text: string;
  /** #RRGGBB. */
  color: string;
  font: string;
  /** Points; null is Auto, which stretches the text to the box. */
  size: number | null;
  diagonal: boolean;
  semitransparent: boolean;
}

export interface PictureWatermark {
  kind: 'picture';
  /** The picture's own size in points, before scaling. */
  widthPt: number;
  heightPt: number;
  /** 1 is the picture's size; null is Auto, which fits it to the text width of an A4 page. */
  scale: number | null;
  washout: boolean;
}

export type WatermarkSpec = TextWatermark | PictureWatermark;

export const DEFAULT_TEXT_WATERMARK: TextWatermark = {
  kind: 'text',
  text: '',
  color: '#C0C0C0',
  font: 'Calibri',
  size: null,
  diagonal: true,
  semitransparent: true,
};

/** Width of the text area of an A4 page with 2.54 cm margins, in points: the box an Auto picture fits. */
const AUTO_PICTURE_WIDTH = 451;

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const vmlShape = (i: Inline) => (i.kind === 'anchor' || i.kind === 'image' ? i.run.getElementsByTagNameNS(VML, 'shape')[0] : undefined);

/** Whether an inline is a watermark Word (or this editor) put in a header. */
export function isWatermark(i: Inline): boolean {
  const id = vmlShape(i)?.getAttribute('id') ?? '';
  if (id.startsWith(PICTURE_WATERMARK_ID)) return true;
  return (i.kind === 'anchor' || i.kind === 'image') && !!i.shape?.text && id.startsWith(WATERMARK_ID);
}

/** The text of the first watermark in some header blocks. */
export function watermarkText(blocks: Block[]): string | null {
  const found = watermarkSpec(blocks);
  return found?.kind === 'text' ? found.text : null;
}

const styleOf = (el: Element | undefined | null): Record<string, string> => {
  const out: Record<string, string> = Object.create(null);
  for (const part of (el?.getAttribute('style') ?? '').split(';')) {
    const at = part.indexOf(':');
    if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return out;
};
const points = (v: string | undefined) => (v?.endsWith('pt') ? parseFloat(v) : NaN);

/** The settings of the first watermark in some header blocks, as the watermark dialog edits them. */
export function watermarkSpec(blocks: Block[]): WatermarkSpec | null {
  for (const b of blocks) {
    if (b.type !== 'p') continue;
    const found = b.inlines.find(isWatermark);
    const shape = found && vmlShape(found);
    if (!found || !shape || (found.kind !== 'anchor' && found.kind !== 'image')) continue;
    const box = styleOf(shape);
    if (shape.getAttribute('id')?.startsWith(PICTURE_WATERMARK_ID)) {
      const data = shape.getElementsByTagNameNS(VML, 'imagedata')[0];
      const w = points(box['width']);
      const h = points(box['height']);
      return { kind: 'picture', widthPt: w || 1, heightPt: h || 1, scale: 1, washout: !!data?.getAttribute('gain') };
    }
    const path = shape.getElementsByTagNameNS(VML, 'textpath')[0];
    const pathStyle = styleOf(path);
    const size = points(pathStyle['font-size']);
    const fill = shape.getElementsByTagNameNS(VML, 'fill')[0];
    return {
      kind: 'text',
      text: found.shape?.text ?? '',
      color: (shape.getAttribute('fillcolor') ?? DEFAULT_TEXT_WATERMARK.color).toUpperCase(),
      font: (pathStyle['font-family'] ?? DEFAULT_TEXT_WATERMARK.font).replace(/^["']|["']$/g, ''),
      size: size > 1 ? size : null,
      diagonal: (parseFloat(box['rotation'] ?? '0') || 0) !== 0,
      semitransparent: !!fill && parseFloat(fill.getAttribute('opacity') ?? '1') < 1,
    };
  }
  return null;
}

const POSITION =
  'z-index:-251657216;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin';
const RUN_OPEN = `<w:r xmlns:w="${W_NS}" xmlns:v="${VML}" xmlns:o="${OFFICE}" xmlns:w10="${WORD10}" xmlns:r="${R_NS}"><w:rPr><w:noProof/></w:rPr><w:pict>`;
const RUN_CLOSE = '</w:pict></w:r>';

/** The box of a text watermark in points: Word's box for Auto, otherwise from the font size and the text length. */
function textBox(w: TextWatermark): { width: number; height: number } {
  const length = Math.max(1, w.text.length);
  if (w.size === null) return { width: TEXT_WIDTH, height: Math.round(Math.min(TEXT_HEIGHT, Math.max(40, TEXT_WIDTH / (length * 0.6)))) };
  return { width: Math.round(w.size * length * 0.6), height: Math.round(w.size) };
}

function parsed(xml: string): Inline {
  const out: Inline[] = [];
  parseRunForInsert(parseXml(xml).documentElement, out);
  const made = out.find(i => i.kind === 'anchor' || i.kind === 'image');
  if (!made) throw new Error('watermark run did not parse');
  return made;
}

/**
 * Text from Design > Watermark: a VML WordArt shape centred on the margins, behind the text
 * (negative z-index), in the section's header; diagonal or level, half transparent or solid.
 */
export function textWatermarkInline(w: TextWatermark, n: number): Inline {
  const { width, height } = textBox(w);
  const size = w.size === null ? '1pt' : `${w.size}pt`;
  const xml =
    RUN_OPEN +
    `<v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e">` +
    `<v:path textpathok="t" o:connecttype="custom"/><v:textpath on="t" fitshape="t"/><o:lock v:ext="edit" text="t" shapetype="t"/></v:shapetype>` +
    `<v:shape id="${WATERMARK_ID}${n}" o:spid="_x0000_s${2048 + n}" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;` +
    `width:${width}pt;height:${height}pt;${w.diagonal ? 'rotation:315;' : ''}${POSITION}" o:allowincell="f" ` +
    `fillcolor="${escapeXml(w.color)}" stroked="f">${w.semitransparent ? '<v:fill opacity=".5"/>' : ''}` +
    `<v:textpath style="font-family:&quot;${escapeXml(w.font)}&quot;;font-size:${size}" string="${escapeXml(w.text)}"/><w10:wrap anchorx="margin" anchory="margin"/>` +
    `</v:shape>` +
    RUN_CLOSE;
  return parsed(xml);
}

/** The diagonal, half-transparent text watermark in a colour, as the editor first offered it. */
export function watermarkInline(text: string, color: string, n: number): Inline {
  return textWatermarkInline({ ...DEFAULT_TEXT_WATERMARK, text, color }, n);
}

/** The size in points a picture watermark is drawn at. */
export function pictureBox(w: PictureWatermark): { width: number; height: number } {
  const scale = w.scale ?? AUTO_PICTURE_WIDTH / Math.max(1, w.widthPt);
  return { width: Math.max(1, Math.round(w.widthPt * scale)), height: Math.max(1, Math.round(w.heightPt * scale)) };
}

/** A picture watermark: the header's picture `relId`, centred behind the text, washed out as Word does when asked. */
export function pictureWatermarkInline(w: PictureWatermark, relId: string, src: string, n: number): Inline {
  const { width, height } = pictureBox(w);
  const xml =
    RUN_OPEN +
    `<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f">` +
    `<v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/>` +
    `<v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/>` +
    `<v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/>` +
    `<v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>` +
    `<v:shape id="${PICTURE_WATERMARK_ID}${n}" o:spid="_x0000_s${3072 + n}" type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;` +
    `width:${width}pt;height:${height}pt;${POSITION}" o:allowincell="f">` +
    `<v:imagedata r:id="${escapeXml(relId)}" o:title=""${w.washout ? ' ' + WASHOUT : ''}/></v:shape>` +
    RUN_CLOSE;
  const made = parsed(xml);
  if (made.kind === 'anchor' || made.kind === 'image') made.src = src;
  return made;
}

/** Removes every watermark from a header's paragraphs; true when one was there. */
export function stripWatermarks(blocks: Block[]): boolean {
  let removed = false;
  for (const b of blocks) {
    if (b.type !== 'p') continue;
    const kept = b.inlines.filter(i => !isWatermark(i));
    if (kept.length !== b.inlines.length) {
      (b as Paragraph).inlines = kept;
      removed = true;
    }
  }
  return removed;
}
