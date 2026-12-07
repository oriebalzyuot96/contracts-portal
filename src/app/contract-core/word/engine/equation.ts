import { LatexError, LatexParser, MathNode } from './equation-parse';
import { M_NS, SIDE_LIMITS } from './equation-symbols';
import { parseXml } from './xml';

export { M_NS } from './equation-symbols';
export { isDisplayMath, ommlLinear, ommlToLatex } from './equation-read';

function el(doc: Document, name: string, attrs: Record<string, string> = {}): Element {
  const e = doc.createElementNS(M_NS, 'm:' + name);
  for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(M_NS, 'm:' + k, v);
  return e;
}

function holder(doc: Document, name: string, node: MathNode | undefined): Element {
  const e = el(doc, name);
  if (node) build(doc, node, e);
  return e;
}

function withPr(doc: Document, name: string, props: Element[], ...parts: Element[]): Element {
  const e = el(doc, name);
  if (props.length) {
    const pr = el(doc, name + 'Pr');
    pr.append(...props);
    e.appendChild(pr);
  }
  e.append(...parts);
  return e;
}

function isPlainRun(r: Element): boolean {
  return Array.from(r.children).some(c => c.localName === 'rPr');
}

function buildText(doc: Document, node: Extract<MathNode, { t: 'text' }>, into: Element) {
  const last = into.lastElementChild;
  const t0 = last?.localName === 'r' ? Array.from(last.children).find(c => c.localName === 't') : undefined;
  if (t0 && isPlainRun(last!) === !!node.plain) {
    t0.textContent += node.v;
    if (/^\s|\s$/.test(t0.textContent ?? '')) t0.setAttribute('xml:space', 'preserve');
    return;
  }
  const r = el(doc, 'r');
  if (node.plain) {
    const pr = el(doc, 'rPr');
    pr.appendChild(el(doc, 'sty', { val: 'p' }));
    r.appendChild(pr);
  }
  const t = el(doc, 't');
  t.textContent = node.v;
  if (/^\s|\s$/.test(node.v)) t.setAttribute('xml:space', 'preserve');
  r.appendChild(t);
  into.appendChild(r);
}

function build(doc: Document, node: MathNode, into: Element): void {
  switch (node.t) {
    case 'text':
      return buildText(doc, node, into);
    case 'seq':
      for (const item of node.items) build(doc, item, into);
      return;
    case 'frac':
      into.appendChild(withPr(doc, 'f', [], holder(doc, 'num', node.num), holder(doc, 'den', node.den)));
      return;
    case 'script': {
      const kind = node.sub && node.sup ? 'sSubSup' : node.sub ? 'sSub' : 'sSup';
      const s = el(doc, kind);
      s.appendChild(holder(doc, 'e', node.base));
      if (node.sub) s.appendChild(holder(doc, 'sub', node.sub));
      if (node.sup) s.appendChild(holder(doc, 'sup', node.sup));
      into.appendChild(s);
      return;
    }
    case 'rad': {
      const pr = node.deg ? [] : [el(doc, 'degHide', { val: '1' })];
      into.appendChild(withPr(doc, 'rad', pr, holder(doc, 'deg', node.deg), holder(doc, 'e', node.body)));
      return;
    }
    case 'nary': {
      const pr = [el(doc, 'chr', { val: node.chr }), el(doc, 'limLoc', { val: SIDE_LIMITS.has(node.chr) ? 'subSup' : 'undOvr' })];
      if (!node.sub) pr.push(el(doc, 'subHide', { val: '1' }));
      if (!node.sup) pr.push(el(doc, 'supHide', { val: '1' }));
      into.appendChild(withPr(doc, 'nary', pr, holder(doc, 'sub', node.sub), holder(doc, 'sup', node.sup), holder(doc, 'e', node.body)));
      return;
    }
    case 'delim': {
      const pr = [el(doc, 'begChr', { val: node.open }), el(doc, 'endChr', { val: node.close })];
      into.appendChild(withPr(doc, 'd', pr, holder(doc, 'e', node.body)));
      return;
    }
    case 'matrix': {
      const cols = node.rows[0]?.length ?? 1;
      const mc = el(doc, 'mc');
      const mcPr = el(doc, 'mcPr');
      mcPr.append(el(doc, 'count', { val: String(cols) }), el(doc, 'mcJc', { val: 'center' }));
      mc.appendChild(mcPr);
      const mcs = el(doc, 'mcs');
      mcs.appendChild(mc);
      const rows = node.rows.map(r => {
        const mr = el(doc, 'mr');
        mr.append(...r.map(c => holder(doc, 'e', c)));
        return mr;
      });
      into.appendChild(withPr(doc, 'm', [mcs], ...rows));
      return;
    }
    case 'func':
      into.appendChild(withPr(doc, 'func', [], holder(doc, 'fName', node.name), holder(doc, 'e', node.body)));
      return;
    case 'lim':
      into.appendChild(withPr(doc, 'limLow', [], holder(doc, 'e', node.base), holder(doc, 'lim', node.lim)));
      return;
    case 'acc':
      into.appendChild(withPr(doc, 'acc', [el(doc, 'chr', { val: node.chr })], holder(doc, 'e', node.body)));
      return;
    case 'bar':
      into.appendChild(withPr(doc, 'bar', [el(doc, 'pos', { val: node.top ? 'top' : 'bot' })], holder(doc, 'e', node.body)));
  }
}

/**
 * The equation as OMML, or null when the input has unbalanced braces or a missing part. Inline it is
 * an m:oMath; `display` wraps that in m:oMathPara, an equation on a line of its own.
 */
export function latexToOmml(latex: string, display = false): Element | null {
  let tree: MathNode;
  try {
    tree = new LatexParser(latex.trim()).parse();
  } catch (e) {
    if (e instanceof LatexError) return null;
    throw e;
  }
  const doc = parseXml(`<m:oMath xmlns:m="${M_NS}"/>`);
  const root = doc.documentElement;
  build(doc, tree, root);
  if (!root.childElementCount) return null;
  return display ? asDisplay(root, true) : root;
}

/** The same equation inline (a bare m:oMath) or on its own line (inside m:oMathPara). */
export function asDisplay(omml: Element, display: boolean): Element {
  const isPara = omml.localName === 'oMathPara';
  if (isPara === display) return omml;
  if (!display) return Array.from(omml.children).find(c => c.localName === 'oMath') ?? omml;
  const para = omml.ownerDocument.createElementNS(M_NS, 'm:oMathPara');
  if (omml.parentNode) omml.parentNode.replaceChild(para, omml);
  para.appendChild(omml);
  return para;
}
