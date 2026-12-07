import { attr, child, childrenNamed, isW, kids, numAttr, onOff, W14_NS } from './xml';
import { hexColor } from './safe';
import type { Border, ParaAttrs, RunAttrs } from './styles.types';

export function readBorder(el: Element | null): Border | undefined {
  if (!el) return undefined;
  const style = attr(el, 'val') ?? 'none';
  return {
    style,
    size: numAttr(el, 'sz') ?? 4,
    color: hexColor(attr(el, 'color')) ?? '#000000',
    space: numAttr(el, 'space') ?? 0,
  };
}

export function readShade(el: Element | null): string | undefined {
  return hexColor(attr(el, 'fill')) ?? undefined;
}

export function readParaAttrs(pPr: Element | null): ParaAttrs {
  const out: ParaAttrs = {};
  if (!pPr) return out;
  for (const c of kids(pPr)) {
    if (!isW(c)) continue;
    switch (c.localName) {
      case 'jc':
        out.jc = attr(c, 'val') ?? undefined;
        break;
      case 'bidi':
        out.bidi = onOff(c)!;
        break;
      case 'keepNext':
        out.keepNext = onOff(c)!;
        break;
      case 'keepLines':
        out.keepLines = onOff(c)!;
        break;
      case 'pageBreakBefore':
        out.pageBreakBefore = onOff(c)!;
        break;
      case 'widowControl':
        out.widowControl = onOff(c)!;
        break;
      case 'contextualSpacing':
        out.contextualSpacing = onOff(c)!;
        break;
      case 'ind': {
        const left = numAttr(c, 'start') ?? numAttr(c, 'left');
        const right = numAttr(c, 'end') ?? numAttr(c, 'right');
        const first = numAttr(c, 'firstLine');
        const hang = numAttr(c, 'hanging');
        if (left !== null) out.left = left;
        if (right !== null) out.right = right;
        if (first !== null) out.firstLine = first;
        if (hang !== null) out.hanging = hang;
        break;
      }
      case 'spacing': {
        const before = numAttr(c, 'before');
        const after = numAttr(c, 'after');
        const line = numAttr(c, 'line');
        if (before !== null) out.before = before;
        if (after !== null) out.after = after;
        if (line !== null) out.line = line;
        const rule = attr(c, 'lineRule');
        if (rule) out.lineRule = rule;
        break;
      }
      case 'numPr': {
        const id = attr(child(c, 'numId'), 'val');
        const lvl = numAttr(child(c, 'ilvl'), 'val');
        if (id !== null) out.numId = id;
        if (lvl !== null) out.ilvl = lvl;
        break;
      }
      case 'tabs':
        out.tabs = childrenNamed(c, 'tab').map(t => ({
          pos: numAttr(t, 'pos') ?? 0,
          val: attr(t, 'val') ?? 'left',
          leader: attr(t, 'leader') ?? 'none',
        }));
        break;
      case 'pBdr':
        out.borders = {
          top: readBorder(child(c, 'top')),
          bottom: readBorder(child(c, 'bottom')),
          left: readBorder(child(c, 'left')),
          right: readBorder(child(c, 'right')),
        };
        break;
      case 'shd':
        out.shade = readShade(c);
        break;
      case 'outlineLvl':
        out.outlineLvl = numAttr(c, 'val') ?? undefined;
        break;
      case 'framePr': {
        const cap = attr(c, 'dropCap');
        out.dropCap = cap === 'drop' || cap === 'margin';
        out.frame = out.dropCap ? undefined : c;
        if (cap === 'margin') out.dropCapMargin = true;
        const gap = numAttr(c, 'hSpace');
        if (out.dropCap && gap) out.dropCapGap = gap;
        break;
      }
      case 'suppressLineNumbers':
        out.noLineNumbers = onOff(c)!;
        break;
      case 'suppressAutoHyphens':
        out.noHyphens = onOff(c)!;
        break;
    }
  }
  return out;
}

export function mergeParaAttrs(base: ParaAttrs, over: ParaAttrs): ParaAttrs {
  const merged: ParaAttrs = { ...base, ...over };
  if (base.tabs && over.tabs) {
    const stops = new Map(base.tabs.map(t => [t.pos, t]));
    for (const t of over.tabs) {
      if (t.val === 'clear') stops.delete(t.pos);
      else stops.set(t.pos, t);
    }
    merged.tabs = [...stops.values()].sort((a, b) => a.pos - b.pos);
  }
  return merged;
}

export function readRunAttrs(rPr: Element | null): RunAttrs {
  const out: RunAttrs = {};
  if (!rPr) return out;
  for (const c of kids(rPr)) {
    if (c.namespaceURI === W14_NS) {
      if (c.localName === 'glow' || c.localName === 'textOutline' || c.localName === 'textFill')
        out[c.localName] = c;
      else if (c.localName === 'shadow') out.shadow14 = c;
      continue;
    }
    if (!isW(c)) continue;
    switch (c.localName) {
      case 'outline':
      case 'shadow':
      case 'emboss':
      case 'imprint':
        out[c.localName] = onOff(c)!;
        break;
      case 'w':
      case 'kern':
      case 'position':
        out[c.localName] = numAttr(c, 'val') ?? undefined;
        break;
      case 'bdr': {
        const val = attr(c, 'val');
        out.bdr = val && val !== 'none' && val !== 'nil' ? (attr(c, 'color') ?? 'auto') : '';
        break;
      }
      case 'rFonts':
        out.ascii = attr(c, 'ascii') ?? undefined;
        out.hAnsi = attr(c, 'hAnsi') ?? undefined;
        out.cs = attr(c, 'cs') ?? undefined;
        out.asciiTheme = attr(c, 'asciiTheme') ?? undefined;
        out.csTheme = attr(c, 'cstheme') ?? undefined;
        break;
      case 'sz':
        out.sz = numAttr(c, 'val') ?? undefined;
        break;
      case 'szCs':
        out.szCs = numAttr(c, 'val') ?? undefined;
        break;
      case 'b':
      case 'bCs':
      case 'i':
      case 'iCs':
      case 'caps':
      case 'smallCaps':
      case 'strike':
      case 'dstrike':
      case 'vanish':
      case 'noProof':
      case 'rtl':
        out[c.localName] = onOff(c)!;
        break;
      case 'lang':
        out.lang = attr(c, 'val') ?? undefined;
        out.langCs = attr(c, 'bidi') ?? undefined;
        break;
      case 'cs':
        out.csFlag = onOff(c)!;
        break;
      case 'u':
        out.u = attr(c, 'val') ?? undefined;
        out.uColor = attr(c, 'color') ?? undefined;
        break;
      case 'color':
        out.color = attr(c, 'val') ?? undefined;
        break;
      case 'highlight':
        out.highlight = attr(c, 'val') ?? undefined;
        break;
      case 'shd':
        out.shade = readShade(c);
        break;
      case 'vertAlign':
        out.vertAlign = attr(c, 'val') ?? undefined;
        break;
      case 'spacing':
        out.spacing = numAttr(c, 'val') ?? undefined;
        break;
    }
  }
  return out;
}
