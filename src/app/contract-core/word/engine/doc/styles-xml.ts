import { applyChp, rPrXml } from './chp';
import { esc, langTag } from './common';
import { applyPap, pPrXml } from './pap';
import { DocModel } from './reader';

const KINDS: Record<number, string> = { 1: 'paragraph', 2: 'character', 3: 'table', 4: 'numbering' };
/** Built-in styles that are the default of their kind. */
const DEFAULT_STI = new Set([0, 65, 105, 107]);
const TABLE_NORMAL_PR =
  '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/>' +
  '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr>';

/** styles.xml from the STSH: names, kinds, inheritance and each style's own properties. */
export function stylesXml(m: DocModel, ns: string): string {
  const font = (i: number) => m.fonts[i] ?? '';
  const f = m.sheet.fonts;
  const attrs = [['ascii', font(f.ascii)], ['eastAsia', font(f.ea)], ['hAnsi', font(f.other)], ['cs', font(f.cs)]]
    .filter(([, v]) => v)
    .map(([k, v]) => ` w:${k}="${esc(v)}"`)
    .join('');
  const lang = langTag(m.fib.lid);
  let x = `<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr>${attrs ? `<w:rFonts${attrs}/>` : ''}<w:sz w:val="20"/><w:szCs w:val="20"/>${lang ? `<w:lang w:val="${lang}"/>` : ''}</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr/></w:pPrDefault></w:docDefaults>`;
  const id = (istd: number) => m.styleIds.get(istd) ?? null;
  m.sheet.styles.forEach((s, istd) => {
    const kind = KINDS[s?.kind ?? 0];
    if (!s || !kind) return;
    const def = DEFAULT_STI.has(s.sti) && (s.sti !== 0 || istd === 0) ? ' w:default="1"' : '';
    let body = `<w:name w:val="${esc(s.name || id(istd) || '')}"/>`;
    if (s.basedOn >= 0 && id(s.basedOn)) body += `<w:basedOn w:val="${esc(id(s.basedOn)!)}"/>`;
    if (s.next >= 0 && s.next !== istd && id(s.next) && kind === 'paragraph') body += `<w:next w:val="${esc(id(s.next)!)}"/>`;
    if (s.papx && kind !== 'character') {
      const pap = applyPap({ istd }, s.papx);
      const numPr = pap.ilfo !== undefined ? `<w:numPr>${pap.ilvl ? `<w:ilvl w:val="${pap.ilvl}"/>` : ''}<w:numId w:val="${Math.max(0, pap.ilfo)}"/></w:numPr>` : '';
      const pPr = pPrXml(pap, '', numPr);
      if (pPr) body += `<w:pPr>${pPr}</w:pPr>`;
    }
    if (s.chpx) {
      const rPr = rPrXml(applyChp({}, s.chpx), m.fonts, () => null);
      if (rPr) body += `<w:rPr>${rPr}</w:rPr>`;
    }
    if (s.sti === 105) body += TABLE_NORMAL_PR;
    x += `<w:style w:type="${kind}"${def} w:styleId="${esc(id(istd) ?? `Style${istd}`)}">${body}</w:style>`;
  });
  return x + '</w:styles>';
}
