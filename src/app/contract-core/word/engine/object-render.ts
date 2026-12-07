/** DOM for drawing objects: pictures, preset shapes, groups, and their rotation and flips. */
import { GroupItem, ObjectInline, ShapeInfo, Crop } from './model';
import { bindDeferred, deferredUrl, isDeferred } from './render/deferred';
import { xformCss } from './xform';
import { cssColor } from './safe';
import { fillStyleDefs } from './shape-fill';
import { fontworkSvg } from './fontwork';

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

/** Preset shapes drawn as polygons, in a 100 by 100 box. */
export const POLYGONS: Record<string, string> = {
  triangle: '50,0 100,100 0,100',
  rtTriangle: '0,0 100,100 0,100',
  diamond: '50,0 100,50 50,100 0,50',
  parallelogram: '25,0 100,0 75,100 0,100',
  trapezoid: '25,0 75,0 100,100 0,100',
  hexagon: '25,0 75,0 100,50 75,100 25,100 0,50',
  octagon: '30,0 70,0 100,30 100,70 70,100 30,100 0,70 0,30',
  pentagon: '50,0 100,38 81,100 19,100 0,38',
  star5: '50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35',
  rightArrow: '0,25 60,25 60,0 100,50 60,100 60,75 0,75',
  leftArrow: '100,25 40,25 40,0 0,50 40,100 40,75 100,75',
  upArrow: '25,100 25,40 0,40 50,0 100,40 75,40 75,100',
  downArrow: '25,0 25,60 0,60 50,100 100,60 75,60 75,0',
  star4: '50,0 62,38 100,50 62,62 50,100 38,62 0,50 38,38',
  star6: '50,0 63,25 93,25 75,50 93,75 63,75 50,100 37,75 7,75 25,50 7,25 37,25',
  chevron: '0,0 70,0 100,50 70,100 0,100 30,50',
  wedgeRectCallout: '0,0 100,0 100,70 45,70 20,100 28,70 0,70',
  wedgeRoundRectCallout: '0,0 100,0 100,70 45,70 20,100 28,70 0,70',
  flowChartDecision: '50,0 100,50 50,100 0,50',
  flowChartData: '20,0 100,0 80,100 0,100',
  plus: '35,0 65,0 65,35 100,35 100,65 65,65 65,100 35,100 35,65 0,65 0,35 35,35',
};

/** A picture source the page may load as a shape's fill: the package's own blob or data URLs only. */
const fillSource = (src: string | null | undefined): string | null => {
  const url = src && isDeferred(src) ? deferredUrl(src) : src;
  return url && /^(blob:|data:image\/)/.test(url)
    ? url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    : null;
};

/** Stroke dash lengths in line widths for the DrawingML dash presets. */
const DASHES: Record<string, number[]> = { dash: [4, 3], sysDash: [3, 1], sysDot: [1, 1], dot: [1, 3], dashDot: [4, 3, 1, 3], lgDash: [8, 3] };

/** An arrowhead as an SVG marker that turns with the line and takes the line's colour. */
function arrowMarker(id: string, type: string, colour: string): string {
  const shape =
    type === 'oval'
      ? '<circle cx="5" cy="5" r="4"/>'
      : type === 'stealth'
        ? '<path d="M0 0L10 5L0 10L3 5Z"/>'
        : type === 'arrow'
          ? '<path d="M0 0L10 5L0 10L0 8L6 5L0 2Z"/>'
          : '<path d="M0 0L10 5L0 10Z"/>';
  return `<marker id="${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" markerUnits="strokeWidth" orient="auto-start-reverse" fill="${colour}">${shape}</marker>`;
}

/** The shape's geometry as SVG; a picture fill (`src`) is stretched over the whole box and clipped to it. */
export function shapeSvg(s: ShapeInfo, src?: string | null): string {
  const picture = s.picture ? fillSource(src) : null;
  const id = `dx-fill-${s.id}`;
  const styleId = `dx-fs-${s.id}`;
  const fill = picture ? `url(#${id})` : s.fillStyle ? `url(#${styleId})` : (cssColor(s.fill) ?? 'none');
  const markers = [['head', s.head], ['tail', s.tail]].map(([end, type]) => (type && type !== 'none' ? arrowMarker(`dx-${end}-${s.id}`, type, cssColor(s.stroke) ?? '#000000') : '')).join('');
  const pattern = picture
    ? `<pattern id="${id}" patternUnits="objectBoundingBox" patternContentUnits="objectBoundingBox" width="1" height="1"><image href="${picture}" x="0" y="0" width="1" height="1" preserveAspectRatio="none"/></pattern>`
    : '';
  const styled = s.fillStyle && !picture ? fillStyleDefs(s.fillStyle, styleId) : '';
  const defs = markers || pattern || styled ? `<defs>${markers}${pattern}${styled}</defs>` : '';
  const width = Number(s.strokeWidth) || 0;
  const dash = DASHES[s.dash ?? ''];
  const opacity = s.alpha !== undefined ? ` fill-opacity="${s.alpha}"` : '';
  const open = s.geom === 'line' || s.geom.startsWith('straightConnector');
  const ends = open ? (s.head && s.head !== 'none' ? ` marker-start="url(#dx-head-${s.id})"` : '') + (s.tail && s.tail !== 'none' ? ` marker-end="url(#dx-tail-${s.id})"` : '') : '';
  const paint = `fill="${fill}"${opacity} stroke="${cssColor(s.stroke) ?? 'none'}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash.map(n => n * Math.max(width, 1)).join(' ')}"` : ''}${ends} vector-effect="non-scaling-stroke"`;
  let body: string;
  if (s.path) body = `<path d="${s.path.d}" ${s.path.open ? paint.replace(`fill="${fill}"`, 'fill="none"') : paint}/>`;
  else if (Object.hasOwn(POLYGONS, s.geom)) body = `<polygon points="${POLYGONS[s.geom]}" ${paint}/>`;
  else if (s.geom === 'ellipse') body = `<ellipse cx="50" cy="50" rx="50" ry="50" ${paint}/>`;
  else if (s.geom === 'roundRect') body = `<rect x="0" y="0" width="100" height="100" rx="12" ry="12" ${paint}/>`;
  else if (s.geom === 'line' || s.geom.startsWith('straightConnector')) body = `<line x1="0" y1="0" x2="100" y2="100" ${paint}/>`;
  else body = `<rect x="0" y="0" width="100" height="100" ${paint}/>`;
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible;display:block">${defs}${body}</svg>`;
}

/** A picture; charts, SmartArt and EMF/WMF/TIFF show the placeholder until they are drawn. */
export function objectImage(src: string, widthPx: number, heightPx: number, look?: { alt?: string; crop?: Crop | null }): HTMLImageElement {
  const img = document.createElement('img');
  img.alt = look?.alt ?? '';
  img.draggable = false;
  img.decoding = 'async';
  if (isDeferred(src)) bindDeferred(img, src, widthPx, heightPx);
  else {
    img.src = src;
    // A cropped picture fills its box with only part of itself, so the whole of it is drawn larger.
    const c = look?.crop;
    const shownWidth = Math.max(0.05, 1 - (c?.l ?? 0) - (c?.r ?? 0));
    const shownHeight = Math.max(0.05, 1 - (c?.t ?? 0) - (c?.b ?? 0));
    smoothWhenShrunk(img, src, widthPx / shownWidth, heightPx / shownHeight);
  }
  return img;
}

/** Pixels per CSS pixel of a shrunk copy: room for zooming in on a high-density screen. */
const SHRUNK_DENSITY = 4;
/** Shrunk copies by source and box size, so a header picture repeated on every page is drawn once. */
const shrunkCopies = new Map<string, Promise<string | null>>();

/**
 * Chrome draws a picture shrunk many times inside a scaled page with a coarse filter, so a large
 * logo in a small box comes out jagged. Such a picture is shown from a copy drawn once at a few
 * times its box size with the high-quality filter instead.
 */
function smoothWhenShrunk(img: HTMLImageElement, src: string, widthPx: number, heightPx: number) {
  if (typeof createImageBitmap !== 'function' || src.startsWith('data:image/svg') || !(widthPx > 0 && heightPx > 0)) return;
  img.addEventListener(
    'load',
    () => {
      const scale = Math.max((widthPx * SHRUNK_DENSITY) / img.naturalWidth, (heightPx * SHRUNK_DENSITY) / img.naturalHeight);
      if (!(scale > 0 && scale < 0.8)) return;
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const key = `${src}|${width}x${height}`;
      let copy = shrunkCopies.get(key);
      if (!copy) {
        copy = shrunkCopy(img, width, height);
        shrunkCopies.set(key, copy);
      }
      void copy.then(url => {
        if (url && img.getAttribute('src') === src) img.src = url;
      });
    },
    { once: true }
  );
}

async function shrunkCopy(img: HTMLImageElement, width: number, height: number): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(img, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
    return blob ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  }
}

function shapeBox(e: HTMLElement, s: ShapeInfo, w: number, h: number, src: string | null = null) {
  e.dataset['shape'] = String(s.id);
  e.dataset['text'] = s.blocks && !s.fontwork ? '1' : '0';
  e.classList.toggle('dx-shadow', !!s.shadow);
  if (s.text) {
    const label = el('div', 'dx-wordart');
    label.textContent = s.text;
    label.style.color = cssColor(s.fill) ?? '';
    label.style.fontSize = `${h * 0.8}px`;
    if (s.textFont) label.style.fontFamily = `"${s.textFont}"`;
    if (s.alpha !== undefined) label.style.opacity = String(s.alpha);
    e.replaceChildren(label);
    return;
  }
  if (s.picture && src && isDeferred(src) && !deferredUrl(src)) {
    const img = document.createElement('img');
    bindDeferred(img, src, w, h);
    img.addEventListener(
      'load',
      () => {
        if (e.isConnected) shapeBox(e, s, w, h, img.src);
      },
      { once: true }
    );
  }
  e.replaceChildren(svgNodes(s.fontwork ? fontworkSvg(s.fontwork, w, h, s.id) : shapeSvg(s, src)));
}

/** Parsed shape markup by its text, copied for each shape that draws the same; cleared when full. */
const svgTemplates = new Map<string, HTMLTemplateElement>();
const SVG_TEMPLATES_MAX = 256;
const UNSAFE_SVG_NODES = 'script, foreignObject';

function svgNodes(svg: string): DocumentFragment {
  let t = svgTemplates.get(svg);
  if (!t) {
    if (svgTemplates.size >= SVG_TEMPLATES_MAX) svgTemplates.clear();
    t = document.createElement('template');
    const parsed = new DOMParser().parseFromString(svg, 'text/html').body;
    parsed.querySelectorAll(UNSAFE_SVG_NODES).forEach(n => n.remove());
    parsed.querySelectorAll('*').forEach(n => {
      for (const a of Array.from(n.attributes)) if (a.name.toLowerCase().startsWith('on')) n.removeAttribute(a.name);
    });
    t.content.append(...Array.from(parsed.childNodes));
    svgTemplates.set(svg, t);
  }
  return t.content.cloneNode(true) as DocumentFragment;
}

/** The children of a group, each placed in the group's box and turned about its own middle. */
function groupChildren(host: HTMLElement, items: GroupItem[], top: boolean) {
  items.forEach((g, k) => {
    let e: HTMLElement;
    if (g.shape) {
      e = el('div', 'dx-gchild');
      shapeBox(e, g.shape, g.w, g.h, g.src);
    } else if (g.items) {
      e = el('div', 'dx-gchild');
      groupChildren(e, g.items, false);
    } else if (g.src) {
      e = objectImage(g.src, g.w, g.h);
      e.className = 'dx-gchild';
    } else e = el('div', 'dx-gchild dx-missing');
    if (top) e.dataset['child'] = String(k);
    const t = xformCss(g.xf);
    e.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px${t ? `;transform:${t}` : ''}`;
    host.appendChild(e);
  });
}

/** A floating object, or an inline shape or group placed in its line. */
export function objectElement(i: ObjectInline, x: number, y: number): HTMLElement {
  const behind = i.kind === 'anchor' && i.behind;
  const minH = Math.max(i.heightPx, 2);
  let css = `left:${x}px;top:${y}px;width:${i.widthPx}px;height:${minH}px;z-index:${behind ? -1 : 2}`;
  let e: HTMLElement;
  if (i.group) {
    e = el('div', 'dx-anchor dx-group');
    groupChildren(e, i.group, true);
  } else if (i.shape) {
    e = el('div', 'dx-anchor dx-shape');
    shapeBox(e, i.shape, i.widthPx, i.heightPx, i.src);
  } else if (i.src) {
    const img = objectImage(i.src, i.widthPx, minH, i);
    img.classList.add('dx-anchor');
    img.classList.toggle('dx-washout', !!i.washout);
    e = img;
  } else e = el('div', 'dx-anchor dx-missing');
  const t = xformCss(i.xf);
  if (t) css += `;transform:${t}`;
  e.style.cssText = css;
  if (e instanceof HTMLImageElement && i.crop) objectImageCrop(e, i.crop);
  return e;
}

/** An inline picture in its line: a turned picture sits turned in the middle of the box it takes. */
export function inlinePicture(i: ObjectInline | undefined, src: string, w: number, h: number): HTMLElement {
  const t = i && xformCss(i.xf);
  if (!i || !t) {
    const img = objectImage(src, w, h, i);
    img.style.cssText = `display:inline-block;width:${w}px;height:${h}px;vertical-align:baseline`;
    if (i?.crop) objectImageCrop(img, i.crop);
    return img;
  }
  const box = el('span', 'dx-turned');
  box.style.cssText = `display:inline-block;position:relative;width:${w}px;height:${h}px;vertical-align:baseline`;
  const img = objectImage(src, i.widthPx, i.heightPx, i);
  img.style.cssText = `position:absolute;left:${(w - i.widthPx) / 2}px;top:${(h - i.heightPx) / 2}px;width:${i.widthPx}px;height:${i.heightPx}px;transform:${t}`;
  if (i.crop) objectImageCrop(img, i.crop);
  box.appendChild(img);
  return box;
}

/**
 * Shows only the uncropped part of a picture, scaled to its box. Set after the element's cssText,
 * which would drop it; browsers without object-view-box (Safari) show the whole picture.
 */
function objectImageCrop(img: HTMLImageElement, c: Crop) {
  img.style.setProperty('object-view-box', `inset(${c.t * 100}% ${c.r * 100}% ${c.b * 100}% ${c.l * 100}%)`);
}

/**
 * Floating objects in the order they stack, bottom first: shapes placed in a line, then each by
 * relativeHeight (20.4.2.3). Objects with the same height keep their document order.
 */
export function stackOrder<T extends { inline: ObjectInline }>(list: readonly T[]): T[] {
  const z = (i: ObjectInline) => (i.kind === 'anchor' ? (i.z ?? 0) : -1);
  return [...list].sort((a, b) => z(a.inline) - z(b.inline));
}
