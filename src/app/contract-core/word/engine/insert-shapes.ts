/**
 * Designed text boxes and simple diagrams for the Insert tools. Both are real DrawingML: a text
 * box is one wps:wsp, a diagram is a group (wpg:wgp) of shapes whose text stays editable, in the
 * chosen theme's hex colours. They anchor to the caret's paragraph and place themselves against
 * the margins, so no page measurement is needed and Word puts them where the editor does.
 */
import { BilingualText, GalleryLang } from './building-blocks';
import { DesignTheme } from './designed-blocks';
import { Editor, ObjectRef } from './editor';
import { DiagramKind, TextBoxDesign } from './insert-shapes.enum';
import { EMU, nextDrawingId } from './objects';
import { A_NS, W_NS, WP_NS, WPS_NS, parseXml } from './xml';

export { DiagramKind, TextBoxDesign };

const WPG_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingGroup';
const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const NS = `xmlns:w="${W_NS}" xmlns:mc="${MC_NS}" xmlns:wps="${WPS_NS}" xmlns:wpg="${WPG_NS}" xmlns:wp="${WP_NS}" xmlns:a="${A_NS}"`;

const emu = (px: number) => String(Math.round(px * EMU));
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface TextLine {
  text: string;
  color: string;
  bold?: boolean;
  italic?: boolean;
  /** Half-points, as w:sz. */
  size?: number;
  align?: 'center' | 'left';
}

function lineXml(l: TextLine, rtl: boolean): string {
  const rPr =
    (l.bold ? '<w:b/><w:bCs/>' : '') +
    (l.italic ? '<w:i/><w:iCs/>' : '') +
    `<w:color w:val="${l.color}"/>` +
    (l.size ? `<w:sz w:val="${l.size}"/><w:szCs w:val="${l.size}"/>` : '') +
    (rtl ? '<w:rtl/>' : '');
  const pPr = (rtl ? '<w:bidi/>' : '') + '<w:spacing w:before="0" w:after="60"/>' + `<w:jc w:val="${l.align ?? 'left'}"/>`;
  return `<w:p><w:pPr>${pPr}</w:pPr><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${esc(l.text)}</w:t></w:r></w:p>`;
}

interface ShapeSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  geom: string;
  fill: string | null;
  line: string | null;
  lineWidthPt?: number;
  lines?: TextLine[];
  anchor?: 't' | 'ctr';
  flipH?: boolean;
}

function shapeXml(s: ShapeSpec, rtl: boolean, child: boolean): string {
  const fill = s.fill ? `<a:solidFill><a:srgbClr val="${s.fill}"/></a:solidFill>` : '<a:noFill/>';
  const ln = s.line
    ? `<a:ln w="${Math.round((s.lineWidthPt ?? 1) * 12700)}"><a:solidFill><a:srgbClr val="${s.line}"/></a:solidFill></a:ln>`
    : '<a:ln><a:noFill/></a:ln>';
  const txbx = s.lines?.length
    ? `<wps:txbx><w:txbxContent>${s.lines.map(l => lineXml(l, rtl)).join('')}</w:txbxContent></wps:txbx>`
    : '';
  const id = nextDrawingId();
  return (
    `<wps:wsp>${child ? `<wps:cNvPr id="${id}" name="Shape ${id}"/>` : ''}<wps:cNvSpPr${s.lines?.length && !child ? ' txBox="1"' : ''}/>` +
    `<wps:spPr><a:xfrm${s.flipH ? ' flipH="1"' : ''}><a:off x="${child ? emu(s.x) : '0'}" y="${child ? emu(s.y) : '0'}"/><a:ext cx="${emu(s.w)}" cy="${emu(s.h)}"/></a:xfrm>` +
    `<a:prstGeom prst="${s.geom}"><a:avLst/></a:prstGeom>${fill}${ln}</wps:spPr>${txbx}` +
    `<wps:bodyPr rot="0" vert="horz" wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="${s.anchor ?? 't'}"/></wps:wsp>`
  );
}

type Wrapping = 'square' | 'topAndBottom';

/** A floating run anchored to its paragraph: `align` places it against the margins. */
function anchoredRun(inner: string, uri: string, requires: string, w: number, h: number, align: string, wrap: Wrapping, name: string): Element {
  const id = nextDrawingId();
  const wrapXml = wrap === 'square' ? '<wp:wrapSquare wrapText="bothSides"/>' : '<wp:wrapTopAndBottom/>';
  const xml =
    `<w:r ${NS}><mc:AlternateContent><mc:Choice Requires="${requires}"><w:drawing>` +
    `<wp:anchor distT="91440" distB="91440" distL="114300" distR="114300" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">` +
    `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="margin"><wp:align>${align}</wp:align></wp:positionH>` +
    `<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${emu(w)}" cy="${emu(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>${wrapXml}` +
    `<wp:docPr id="${id}" name="${name} ${id}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic>` +
    `</wp:anchor></w:drawing></mc:Choice><mc:Fallback/></mc:AlternateContent></w:r>`;
  return parseXml(xml).documentElement;
}

const BOX_TEXT = {
  simple: { ar: '[اكتب النص هنا]', en: '[Type your text here]' },
  quote: { ar: '«اكتب هنا اقتباسًا أو جملة تريد إبرازها»', en: '“Type a quotation or a sentence you want to stand out”' },
  sidebarTitle: { ar: 'عنوان جانبي', en: 'Sidebar title' },
  sidebarBody: { ar: '[اكتب هنا ملاحظات جانبية تكمل النص الرئيسي]', en: '[Type side notes that go with the main text]' },
  noteTitle: { ar: 'ملاحظة', en: 'Note' },
  noteBody: { ar: '[اكتب الملاحظة هنا]', en: '[Type the note here]' },
  node: { ar: '[نص]', en: '[Text]' },
} satisfies Record<string, BilingualText>;

/** The run of one designed text box. The sidebar sits at the outer margin of the reading direction. */
export function textBoxRun(design: TextBoxDesign, theme: DesignTheme, lang: GalleryLang): Element {
  const rtl = lang === GalleryLang.Ar;
  const t = (k: keyof typeof BOX_TEXT) => BOX_TEXT[k][lang];
  const far = rtl ? 'left' : 'right';
  const make = (s: Omit<ShapeSpec, 'x' | 'y'>, align: string, wrap: Wrapping) =>
    anchoredRun(shapeXml({ ...s, x: 0, y: 0 }, rtl, false), WPS_NS, 'wps', s.w, s.h, align, wrap, 'Text Box');
  switch (design) {
    case TextBoxDesign.Simple:
      return make(
        { w: 260, h: 90, geom: 'rect', fill: 'FFFFFF', line: theme.primary, lines: [{ text: t('simple'), color: theme.muted }] },
        'center',
        'topAndBottom'
      );
    case TextBoxDesign.Quote:
      return make(
        {
          w: 420,
          h: 110,
          geom: 'roundRect',
          fill: theme.soft,
          line: null,
          anchor: 'ctr',
          lines: [{ text: t('quote'), color: theme.primary, italic: true, size: 28, align: 'center' }],
        },
        'center',
        'topAndBottom'
      );
    case TextBoxDesign.Sidebar:
      return make(
        {
          w: 190,
          h: 300,
          geom: 'rect',
          fill: theme.primary,
          line: null,
          lines: [
            { text: t('sidebarTitle'), color: theme.onPrimary, bold: true, size: 26 },
            { text: t('sidebarBody'), color: theme.onPrimary, size: 20 },
          ],
        },
        far,
        'square'
      );
    case TextBoxDesign.Note:
      return make(
        {
          w: 320,
          h: 96,
          geom: 'rect',
          fill: theme.soft,
          line: theme.primary,
          lineWidthPt: 1.5,
          lines: [
            { text: t('noteTitle'), color: theme.primary, bold: true },
            { text: t('noteBody'), color: theme.muted, size: 20 },
          ],
        },
        'center',
        'topAndBottom'
      );
  }
}

const NODE = { w: 130, h: 56, gap: 34 };

function node(x: number, y: number, theme: DesignTheme, text: string, strong: boolean, geom = 'roundRect', w = NODE.w, h = NODE.h): ShapeSpec {
  return {
    x,
    y,
    w,
    h,
    geom,
    fill: strong ? theme.primary : theme.soft,
    line: strong ? null : theme.line,
    anchor: 'ctr',
    lines: [{ text, color: strong ? theme.onPrimary : theme.primary, bold: true, size: 20, align: 'center' }],
  };
}

const connector = (x: number, y: number, w: number, h: number, theme: DesignTheme): ShapeSpec => ({
  x,
  y,
  w,
  h,
  geom: 'rect',
  fill: theme.line,
  line: null,
});

function diagramShapes(kind: DiagramKind, theme: DesignTheme, text: string, rtl: boolean): { shapes: ShapeSpec[]; w: number; h: number } {
  const arrow = (x: number, y: number, w: number, h: number, geom: string): ShapeSpec => ({ x, y, w, h, geom, fill: theme.primary, line: null });
  switch (kind) {
    case DiagramKind.List: {
      const w = 360;
      const shapes = [0, 1, 2].map(i => node(0, i * (NODE.h + 12), theme, text, i === 0, 'roundRect', w));
      return { shapes, w, h: 3 * NODE.h + 24 };
    }
    case DiagramKind.Process: {
      const step = NODE.w + NODE.gap;
      const w = 3 * NODE.w + 2 * NODE.gap;
      const shapes: ShapeSpec[] = [];
      for (let i = 0; i < 3; i++) {
        const x = rtl ? w - NODE.w - i * step : i * step;
        shapes.push(node(x, 0, theme, text, i === 0));
        if (i < 2)
          shapes.push(arrow(rtl ? x - NODE.gap + 6 : x + NODE.w + 6, NODE.h / 2 - 10, NODE.gap - 12, 20, rtl ? 'leftArrow' : 'rightArrow'));
      }
      return { shapes, w, h: NODE.h };
    }
    case DiagramKind.Cycle: {
      const w = 3 * NODE.w;
      const h = 3 * NODE.h + 2 * NODE.gap;
      const mid = (w - NODE.w) / 2;
      const low = (h - NODE.h) / 2;
      const side = (first: boolean) => (first !== rtl ? w - NODE.w : 0);
      const turn = 26;
      const shapes = [
        node(mid, 0, theme, text, true, 'ellipse'),
        node(side(true), low, theme, text, false, 'ellipse'),
        node(mid, h - NODE.h, theme, text, false, 'ellipse'),
        node(side(false), low, theme, text, false, 'ellipse'),
        arrow(side(true) + NODE.w / 2 - turn / 2, low - NODE.gap + 4, turn, NODE.gap - 8, 'downArrow'),
        arrow(side(true) + NODE.w / 2 - turn / 2, low + NODE.h + 4, turn, NODE.gap - 8, 'downArrow'),
        arrow(side(false) + NODE.w / 2 - turn / 2, low + NODE.h + 4, turn, NODE.gap - 8, 'upArrow'),
        arrow(side(false) + NODE.w / 2 - turn / 2, low - NODE.gap + 4, turn, NODE.gap - 8, 'upArrow'),
      ];
      return { shapes, w, h };
    }
    case DiagramKind.Hierarchy: {
      const w = 3 * NODE.w + 2 * 20;
      const top = (w - NODE.w) / 2;
      const rowY = NODE.h + NODE.gap;
      const xs = [0, NODE.w + 20, 2 * (NODE.w + 20)];
      const railY = NODE.h + NODE.gap / 2;
      const shapes = [
        connector(w / 2 - 1, NODE.h, 2, NODE.gap / 2, theme),
        connector(NODE.w / 2, railY - 1, w - NODE.w, 2, theme),
        ...xs.map(x => connector(x + NODE.w / 2 - 1, railY, 2, NODE.gap / 2, theme)),
        node(top, 0, theme, text, true, 'rect'),
        ...xs.map(x => node(x, rowY, theme, text, false, 'rect')),
      ];
      return { shapes, w, h: rowY + NODE.h };
    }
  }
}

/** The run of one diagram: a group of shapes, centred between the margins, the text below it. */
export function diagramRun(kind: DiagramKind, theme: DesignTheme, lang: GalleryLang): Element {
  const rtl = lang === GalleryLang.Ar;
  const { shapes, w, h } = diagramShapes(kind, theme, BOX_TEXT.node[lang], rtl);
  const group =
    `<wpg:wgp><wpg:cNvGrpSpPr/><wpg:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/>` +
    `<a:chOff x="0" y="0"/><a:chExt cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm></wpg:grpSpPr>` +
    `${shapes.map(s => shapeXml(s, rtl, true)).join('')}</wpg:wgp>`;
  return anchoredRun(group, WPG_NS, 'wpg', w, h, 'center', 'topAndBottom', 'Diagram');
}

/** Inserts a designed text box at the caret's paragraph, as one undo step. */
export function insertDesignedTextBox(ed: Editor, design: TextBoxDesign, theme: DesignTheme, lang: GalleryLang): ObjectRef {
  return ed.insertDrawingRun(textBoxRun(design, theme, lang));
}

/** Inserts a diagram at the caret's paragraph, as one undo step. */
export function insertDiagram(ed: Editor, kind: DiagramKind, theme: DesignTheme, lang: GalleryLang): ObjectRef {
  return ed.insertDrawingRun(diagramRun(kind, theme, lang));
}
