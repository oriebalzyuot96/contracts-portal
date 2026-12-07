import { ACCENT_NAMES, FUNCS, LIMIT_FUNCS, MATRICES, M_NS, REVERSE } from './equation-symbols';

export const mPart = (e: Element | undefined, name: string): Element | undefined =>
  e ? Array.from(e.children).find(c => c.localName === name) : undefined;
export const mVal = (e: Element | undefined, name: string): string | null => {
  const p = mPart(e, name);
  return p?.getAttributeNS(M_NS, 'val') ?? p?.getAttribute('m:val') ?? null;
};
export const mProps = (e: Element): Element | undefined => mPart(e, e.localName + 'Pr');

/** The text of an m:r, from its m:t (or w:t) children. */
export function runText(r: Element): string {
  return Array.from(r.children)
    .filter(c => c.localName === 't')
    .map(t => t.textContent ?? '')
    .join('');
}

/** Upright text: m:sty="p" or m:nor (normal text) on the run. */
export function isPlainRun(r: Element): boolean {
  const pr = mPart(r, 'rPr');
  return !!pr && (mVal(pr, 'sty') === 'p' || !!mPart(pr, 'nor'));
}

/** An equation on a line of its own (m:oMathPara) rather than in the text. */
export function isDisplayMath(e: Element): boolean {
  return e.localName === 'oMathPara';
}

function group(text: string): string {
  return text.length > 1 ? `{${text}}` : text;
}

const fence = (c: string) => (c === '' ? '.' : c === '{' || c === '}' ? `\\${c}` : c);
const ENV_BY_FENCE = new Map(Object.entries(MATRICES).filter(([, f]) => f).map(([k, f]) => [f!.join(''), k]));

/** The children of an m:d's m:e parts; several parts are separated by its m:sepChr (| by default). */
function delimBody(e: Element, read: (x: Element) => string): string {
  const parts = Array.from(e.children).filter(c => c.localName === 'e');
  return parts.map(read).join(mVal(mProps(e), 'sepChr') ?? '|');
}

function matrixLatex(e: Element, env: string): string {
  const rows = Array.from(e.children)
    .filter(c => c.localName === 'mr')
    .map(mr => Array.from(mr.children).filter(c => c.localName === 'e').map(ommlToLatex).join('&'));
  return `\\begin{${env}}${rows.join('\\\\')}\\end{${env}}`;
}

/** The equation back as linear input, for editing; symbols the input knows come back as \name. */
export function ommlToLatex(e: Element): string {
  const body = (x: Element | undefined) => (x ? Array.from(x.children).map(ommlToLatex).join('') : '');
  switch (e.localName) {
    case 'oMathPara':
      return Array.from(e.children)
        .filter(c => c.localName === 'oMath')
        .map(ommlToLatex)
        .join(' ');
    case 'oMath':
    case 'e':
    case 'num':
    case 'den':
    case 'sub':
    case 'sup':
    case 'deg':
    case 'fName':
    case 'lim':
      return body(e);
    case 'r': {
      const text = runText(e);
      if (isPlainRun(e)) return FUNCS.has(text) ? `\\${text}` : `\\text{${text}}`;
      return [...text].map(c => (REVERSE.has(c) ? `\\${REVERSE.get(c)} ` : c)).join('');
    }
    case 'f':
      return `\\frac{${body(mPart(e, 'num'))}}{${body(mPart(e, 'den'))}}`;
    case 'sSup':
      return `${group(body(mPart(e, 'e')))}^${group(body(mPart(e, 'sup')))}`;
    case 'sSub':
      return `${group(body(mPart(e, 'e')))}_${group(body(mPart(e, 'sub')))}`;
    case 'sSubSup':
      return `${group(body(mPart(e, 'e')))}_${group(body(mPart(e, 'sub')))}^${group(body(mPart(e, 'sup')))}`;
    case 'sPre':
      return `{}_${group(body(mPart(e, 'sub')))}^${group(body(mPart(e, 'sup')))}${group(body(mPart(e, 'e')))}`;
    case 'rad': {
      const deg = body(mPart(e, 'deg'));
      return `\\sqrt${deg ? `[${deg}]` : ''}{${body(mPart(e, 'e'))}}`;
    }
    case 'nary': {
      const chr = mVal(mProps(e), 'chr') ?? '∫';
      const sub = body(mPart(e, 'sub'));
      const sup = body(mPart(e, 'sup'));
      return `\\${REVERSE.get(chr) ?? 'sum'}${sub ? `_${group(sub)}` : ''}${sup ? `^${group(sup)}` : ''} ${group(body(mPart(e, 'e')))}`;
    }
    case 'd': {
      const pr = mProps(e);
      const open = mVal(pr, 'begChr') ?? '(';
      const close = mVal(pr, 'endChr') ?? ')';
      const parts = Array.from(e.children).filter(c => c.localName === 'e');
      const inner = parts.length === 1 ? Array.from(parts[0].children).filter(c => !c.localName.endsWith('Pr')) : [];
      const env = ENV_BY_FENCE.get(open + close);
      if (env && inner.length === 1 && inner[0].localName === 'm') return matrixLatex(inner[0], env);
      return `\\left${fence(open)}${delimBody(e, body)}\\right${fence(close)}`;
    }
    case 'm':
      return matrixLatex(e, 'matrix');
    case 'func': {
      const arg = body(mPart(e, 'e'));
      return `${body(mPart(e, 'fName'))}${arg ? ` ${group(arg)}` : ''}`;
    }
    case 'limLow':
    case 'limUpp': {
      const base = body(mPart(e, 'e'));
      const lim = body(mPart(e, 'lim'));
      const name = base.replace(/^\\/, '');
      if (e.localName === 'limLow' && LIMIT_FUNCS.has(name)) return `\\${name}_${group(lim)}`;
      return `${group(base)}${e.localName === 'limLow' ? '_' : '^'}${group(lim)}`;
    }
    case 'acc': {
      const chr = mVal(mProps(e), 'chr') ?? '̂';
      return `\\${ACCENT_NAMES.get(chr) ?? 'hat'}{${body(mPart(e, 'e'))}}`;
    }
    case 'bar':
      return `\\${mVal(mProps(e), 'pos') === 'top' ? 'overline' : 'underline'}{${body(mPart(e, 'e'))}}`;
    case 'eqArr':
      return Array.from(e.children)
        .filter(c => c.localName === 'e')
        .map(ommlToLatex)
        .join(' ');
    case 'box':
    case 'borderBox':
    case 'phant':
    case 'groupChr':
      return body(mPart(e, 'e'));
    default:
      if (e.localName.endsWith('Pr')) return '';
      return e.children.length ? body(e) : e.namespaceURI === M_NS ? (e.textContent ?? '') : '';
  }
}

const CONTAINERS = new Set(['oMath', 'e', 'num', 'den', 'sub', 'sup', 'deg', 'fName', 'lim', 'box', 'borderBox', 'phant', 'groupChr']);

/** The equation as one line of text, for search, counts and exports: fractions as (a)/(b), roots as √, powers with ^ and subscripts with _. */
export function ommlLinear(e: Element): string {
  const body = (x: Element | undefined) => (x ? Array.from(x.children).map(ommlLinear).join('') : '');
  const wrap = (s: string) => (s.length > 1 ? `(${s})` : s);
  switch (e.localName) {
    case 'oMathPara':
      return Array.from(e.children)
        .filter(c => c.localName === 'oMath')
        .map(ommlLinear)
        .join(' ');
    case 'r':
      return runText(e);
    case 'f':
      return `${wrap(body(mPart(e, 'num')))}/${wrap(body(mPart(e, 'den')))}`;
    case 'sSup':
      return `${body(mPart(e, 'e'))}^${wrap(body(mPart(e, 'sup')))}`;
    case 'sSub':
      return `${body(mPart(e, 'e'))}_${wrap(body(mPart(e, 'sub')))}`;
    case 'sSubSup':
      return `${body(mPart(e, 'e'))}_${wrap(body(mPart(e, 'sub')))}^${wrap(body(mPart(e, 'sup')))}`;
    case 'sPre':
      return `_${wrap(body(mPart(e, 'sub')))}^${wrap(body(mPart(e, 'sup')))}${body(mPart(e, 'e'))}`;
    case 'rad': {
      const deg = body(mPart(e, 'deg'));
      return `${deg ? wrap(deg) : ''}√${wrap(body(mPart(e, 'e')))}`;
    }
    case 'nary': {
      const chr = mVal(mProps(e), 'chr') ?? '∫';
      const sub = body(mPart(e, 'sub'));
      const sup = body(mPart(e, 'sup'));
      return `${chr}${sub ? `_${wrap(sub)}` : ''}${sup ? `^${wrap(sup)}` : ''} ${body(mPart(e, 'e'))}`.trimEnd();
    }
    case 'd': {
      const pr = mProps(e);
      return `${mVal(pr, 'begChr') ?? '('}${delimBody(e, body)}${mVal(pr, 'endChr') ?? ')'}`;
    }
    case 'm': {
      const rows = Array.from(e.children)
        .filter(c => c.localName === 'mr')
        .map(mr => Array.from(mr.children).filter(c => c.localName === 'e').map(body).join('&'));
      return `■(${rows.join('@')})`;
    }
    case 'eqArr':
      return `█(${Array.from(e.children).filter(c => c.localName === 'e').map(body).join('@')})`;
    case 'func': {
      const arg = body(mPart(e, 'e'));
      return `${body(mPart(e, 'fName'))}${arg ? ' ' + arg : ''}`;
    }
    case 'limLow':
      return `${body(mPart(e, 'e'))}_${wrap(body(mPart(e, 'lim')))}`;
    case 'limUpp':
      return `${body(mPart(e, 'e'))}^${wrap(body(mPart(e, 'lim')))}`;
    case 'acc':
      return `${body(mPart(e, 'e'))}${mVal(mProps(e), 'chr') ?? '̂'}`;
    case 'bar':
      return `${body(mPart(e, 'e'))}${mVal(mProps(e), 'pos') === 'top' ? '̅' : '̲'}`;
    default:
      if (e.localName.endsWith('Pr')) return '';
      return CONTAINERS.has(e.localName) ? body(e) : (e.textContent ?? '');
  }
}
