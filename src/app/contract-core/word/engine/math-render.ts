import { MATH_FONT, MathBox } from './math-layout';
import type { Seg } from './layout';

const SVG_NS = 'http://www.w3.org/2000/svg';

const n = (v: number) => String(Math.round(v * 100) / 100);

/**
 * Draws a laid out equation as an SVG sized to its box, the baseline `asc` from the top. It paints
 * in currentColor and always runs left to right, also inside right-to-left text.
 */
export function renderMath(box: MathBox, label = ''): SVGSVGElement {
  const h = box.asc + box.desc;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', n(box.w));
  svg.setAttribute('height', n(h));
  svg.setAttribute('viewBox', `0 ${n(-box.asc)} ${n(box.w)} ${n(h)}`);
  svg.setAttribute('font-family', MATH_FONT);
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('direction', 'ltr');
  svg.style.cssText = 'overflow:visible;direction:ltr;unicode-bidi:isolate;display:block';
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else svg.setAttribute('aria-hidden', 'true');
  for (const g of box.glyphs) {
    const t = document.createElementNS(SVG_NS, 'text');
    t.setAttribute('font-size', n(g.px));
    if (g.italic) t.setAttribute('font-style', 'italic');
    if (g.sx || g.sy) t.setAttribute('transform', `translate(${n(g.x)} ${n(g.y)}) scale(${n(g.sx ?? 1)} ${n(g.sy ?? 1)})`);
    else {
      t.setAttribute('x', n(g.x));
      t.setAttribute('y', n(g.y));
    }
    t.textContent = g.text;
    svg.appendChild(t);
  }
  for (const s of box.strokes) {
    const p = document.createElementNS(SVG_NS, 'polyline');
    p.setAttribute('points', s.pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' '));
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', n(s.w));
    p.setAttribute('stroke-linejoin', 'round');
    p.setAttribute('stroke-linecap', 'round');
    svg.appendChild(p);
  }
  return svg;
}

/**
 * The page element of an equation segment: a box as wide as the equation whose bottom sits its depth
 * below the text baseline, so the equation's own baseline lines up with the text around it.
 */
export function mathSegment(s: Seg & { math: MathBox }): HTMLElement {
  const box = document.createElement('span');
  box.className = 'dx-math';
  box.dataset['s'] = String(s.start);
  box.dataset['e'] = String(s.end);
  const color = s.rev?.color ?? s.style.color;
  box.style.cssText =
    `display:inline-block;position:relative;width:${n(s.math.w)}px;height:${n(s.math.asc + s.math.desc)}px;` +
    `vertical-align:${n(-s.math.desc)}px;line-height:0;${color ? `color:${color};` : ''}`;
  box.appendChild(renderMath(s.math));
  return box;
}
