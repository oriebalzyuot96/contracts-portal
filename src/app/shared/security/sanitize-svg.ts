const SVG_NS = 'http://www.w3.org/2000/svg';

const ELEMENTS = new Set([
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'title',
  'desc',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'image',
  'mask',
  'clipPath',
  'pattern',
  'marker',
  'style',
  'linearGradient',
  'radialGradient',
  'stop',
  'filter',
  'feBlend',
  'feColorMatrix',
  'feComponentTransfer',
  'feComposite',
  'feConvolveMatrix',
  'feDiffuseLighting',
  'feDisplacementMap',
  'feDropShadow',
  'feFlood',
  'feFuncA',
  'feFuncB',
  'feFuncG',
  'feFuncR',
  'feGaussianBlur',
  'feMerge',
  'feMergeNode',
  'feMorphology',
  'feOffset',
  'feSpecularLighting',
  'feTile',
  'feTurbulence',
  'feDistantLight',
  'fePointLight',
  'feSpotLight',
  'animateTransform',
]);

const RASTER_DATA_URL = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;
const UNSAFE_CSS =
  /expression\s*\(|javascript:|vbscript:|@import|behavior\s*:|-moz-binding|url\s*\(\s*(?!['"]?#)/i;
const MAX_BYTES = 2_000_000;

function isSafeReference(value: string): boolean {
  const v = value.trim();
  return v.startsWith('#') || RASTER_DATA_URL.test(v);
}

function cleanStyleAttribute(value: string): string {
  return value
    .split(';')
    .filter(declaration => !UNSAFE_CSS.test(declaration))
    .join(';');
}

function cleanElement(el: Element): boolean {
  if (el.namespaceURI !== SVG_NS || !ELEMENTS.has(el.localName)) return false;
  if (el.localName === 'animateTransform' && el.getAttribute('attributeName') !== 'transform') {
    return false;
  }
  if (el.localName === 'style' && UNSAFE_CSS.test(el.textContent ?? '')) return false;

  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (name.startsWith('on')) {
      el.removeAttribute(attr.name);
    } else if (name === 'href' || name === 'xlink:href') {
      if (!isSafeReference(attr.value)) el.removeAttribute(attr.name);
    } else if (name === 'style') {
      el.setAttribute(attr.name, cleanStyleAttribute(attr.value));
    } else if (
      UNSAFE_CSS.test(attr.value) ||
      /^\s*(?:javascript|vbscript|data):/i.test(attr.value)
    ) {
      el.removeAttribute(attr.name);
    }
  }
  return true;
}

/**
 * An SVG file reduced to drawing elements and presentation attributes: no script, foreignObject,
 * animation of links, event handler, external reference or non-SVG element survives. Returns ''
 * for anything that is not well-formed SVG, carries an entity declaration (expansion bomb) or is
 * larger than 2 MB. The result is safe to bind as markup.
 */
export function sanitizeSvg(source: string): string {
  if (!source || source.length > MAX_BYTES || /<!ENTITY/i.test(source)) return '';
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg' || root.namespaceURI !== SVG_NS) return '';
  if (doc.getElementsByTagName('parsererror').length) return '';

  const doomed: Element[] = [];
  const all = [root, ...Array.from(root.querySelectorAll('*'))];
  for (const el of all) if (!cleanElement(el)) doomed.push(el);
  if (doomed.includes(root)) return '';
  for (const el of doomed) el.remove();

  return new XMLSerializer().serializeToString(root);
}
