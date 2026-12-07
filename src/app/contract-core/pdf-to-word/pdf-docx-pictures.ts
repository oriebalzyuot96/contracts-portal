import { escapeXml, paragraphXml } from './pdf-docx-xml';
import { xmlColour } from './utils';
import type { DocxBackground, DocxPicture, DocxShape, DocxTextBox } from './pdf-docx.types';

const EMU_PER_POINT = 12700;
const WPS_URI = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
const PIC_URI = 'http://schemas.openxmlformats.org/drawingml/2006/picture';

const emu = (points: number): number => Math.max(0, Math.round(points * EMU_PER_POINT));
const offset = (points: number): number => Math.round(points * EMU_PER_POINT);

export const pictureMediaName = (pageIndex: number, index: number, mime: DocxBackground['mime']): string =>
  `media/page${pageIndex + 1}_${index + 1}.${mime === 'image/png' ? 'png' : 'jpg'}`;

/** Pictures, shapes and text boxes stack this far above the watermarks, which keep their own id as order: Word needs every order to differ. */
const ABOVE_WATERMARKS = 100000;

function anchorXml(
  id: number,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  behind: boolean,
  graphic: string,
  order = id + ABOVE_WATERMARKS,
  fromParagraph = false,
  offPage = false
): string {
  return (
    '<w:r><w:drawing>' +
    `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${order}" behindDoc="${behind ? 1 : 0}" locked="0" layoutInCell="0" allowOverlap="1">` +
    '<wp:simplePos x="0" y="0"/>' +
    `<wp:positionH relativeFrom="page"><wp:posOffset>${offPage ? offset(x) : emu(x)}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="${fromParagraph ? 'paragraph' : 'page'}"><wp:posOffset>${fromParagraph || offPage ? offset(y) : emu(y)}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${emu(w)}" cy="${emu(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>` +
    `<wp:docPr id="${id}" name="${escapeXml(name)}" descr=""/><wp:cNvGraphicFramePr/>${graphic}` +
    '</wp:anchor></w:drawing></w:r>'
  );
}

/**
 * One image of a page at its own place and size, anchored to the page or, given the top of the
 * paragraph it is written in, to that paragraph, so it moves with the text around it.
 */
export function pictureAnchorXml(relId: string, id: number, picture: DocxPicture, paragraphTop?: number): string {
  const cx = emu(picture.width);
  const cy = emu(picture.height);
  const name = `Picture ${id}`;
  const graphic =
    `<a:graphic><a:graphicData uri="${PIC_URI}">` +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData></a:graphic>';
  const along = paragraphTop !== undefined;
  const y = along ? picture.y - paragraphTop : picture.y;
  return anchorXml(id, name, picture.x, y, picture.width, picture.height, picture.behind, graphic, id + ABOVE_WATERMARKS, along);
}

const solid = (color: string): string => `<a:solidFill><a:srgbClr val="${xmlColour(color)}"/></a:solidFill>`;

/** The outline and fill of a shape's wps:spPr children. */
function paintXml(shape: DocxShape): string {
  const fill = shape.fill ? solid(shape.fill) : '<a:noFill/>';
  const outline = shape.stroke
    ? `<a:ln w="${emu(shape.strokeWidth)}">${solid(shape.stroke)}</a:ln>`
    : '<a:ln><a:noFill/></a:ln>';
  return fill + outline;
}

const ROTATION_UNIT = 60000;

/** Word rejects a file whose text box ends with a table: the last child must be a paragraph. */
function boxContentXml(box: DocxTextBox): string {
  const content = box.paragraphs.map(p => paragraphXml(p)).join('');
  return content.endsWith('</w:p>') ? content : content + '<w:p/>';
}

/** A box with paragraphs of its own, anchored to the page in front of the text. */
export function textBoxAnchorXml(id: number, box: DocxTextBox): string {
  const name = `Text box ${id}`;
  const shape: DocxShape = { ...box, line: false, x: box.x, y: box.y };
  const rotation = box.rotation ? ` rot="${Math.round((((box.rotation % 360) + 360) % 360) * ROTATION_UNIT)}"` : '';
  const vertical = box.vertical === 90 ? ' vert="vert"' : box.vertical === 270 ? ' vert="vert270"' : '';
  const graphic =
    `<a:graphic><a:graphicData uri="${WPS_URI}"><wps:wsp><wps:cNvSpPr txBox="1"/>` +
    `<wps:spPr><a:xfrm${rotation}><a:off x="0" y="0"/><a:ext cx="${emu(box.width)}" cy="${emu(box.height)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${paintXml(shape)}</wps:spPr>` +
    `<wps:txbx><w:txbxContent>${boxContentXml(box)}</w:txbxContent></wps:txbx>` +
    `<wps:bodyPr${vertical}${box.noWrap ? ' wrap="none"' : ''} lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"><a:noAutofit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic>`;
  return anchorXml(id, name, box.x, box.y, box.width, box.height, !!box.behind, graphic, box.behind ? id : id + ABOVE_WATERMARKS, false, !!box.rotation);
}

/** A rectangle or ruled line, anchored to the page behind the text. */
export function shapeAnchorXml(id: number, shape: DocxShape): string {
  const name = `${shape.line ? 'Rule' : 'Box'} ${id}`;
  const cx = emu(shape.width);
  const cy = emu(shape.height);
  const geometry = shape.line ? 'line' : 'rect';
  const graphic =
    `<a:graphic><a:graphicData uri="${WPS_URI}"><wps:wsp><wps:cNvSpPr/>` +
    `<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="${geometry}"><a:avLst/></a:prstGeom>${paintXml(shape)}</wps:spPr>` +
    '<wps:bodyPr/></wps:wsp></a:graphicData></a:graphic>';
  return anchorXml(id, name, shape.x, shape.y, shape.width, shape.height, true, graphic);
}
