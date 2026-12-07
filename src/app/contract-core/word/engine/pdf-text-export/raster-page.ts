/**
 * A page drawn as a picture: the page copy rendered by the browser through an SVG foreignObject
 * onto a canvas and encoded as JPEG. Used for the image export and for pages the text writer
 * cannot draw with the bundled fonts.
 */
import { ImageQuality } from './pdf-text-export.enum';
import type { ExportFrame, ExportPage } from './pdf-text-export.types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
/** Canvas pixels per CSS pixel: 2 keeps 10 pt text sharp when printed, at a few hundred KB a page. */
const QUALITY: Record<ImageQuality, { scale: number; jpeg: number }> = {
  [ImageQuality.High]: { scale: 2, jpeg: 0.9 },
  [ImageQuality.Standard]: { scale: 1.5, jpeg: 0.75 },
  [ImageQuality.Small]: { scale: 1, jpeg: 0.55 },
};

/** The JPEG quality embedded pictures are re-encoded at. */
export const jpegQuality = (q: ImageQuality) => QUALITY[q].jpeg;
export const PT_PER_PX = 0.75;
/** Pages drawn at the same time; more only adds memory, the raster threads are already busy. */
export const PARALLEL_PAGES = 3;

/** Rules that can touch a page copy: the editor's document classes, and the theme rules that define the tokens they read. */
const isPageRule = (r: CSSStyleRule) =>
  /\.dx-/.test(r.selectorText) ||
  (/\.wce-root|:root/.test(r.selectorText) && r.cssText.includes('--'));

/**
 * Text of the style rules the page copies need. Every page is drawn from its own SVG, so the
 * browser parses this once per page; the app's full stylesheet would cost a second a page.
 */
export function pageCss(): string {
  let css = '';
  const take = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      // Web fonts cannot load inside an SVG image; the system fallback of each face is used.
      if (rule instanceof CSSFontFaceRule) continue;
      if (rule instanceof CSSStyleRule) {
        if (isPageRule(rule)) css += rule.cssText + '\n';
      } else if (
        'cssRules' in rule &&
        /print/.test((rule as CSSMediaRule).conditionText ?? '') === false
      ) {
        const inner = (rule as CSSGroupingRule).cssRules;
        if (inner && Array.from(inner).some(r => r instanceof CSSStyleRule && isPageRule(r)))
          css += rule.cssText + '\n';
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      take(sheet.cssRules);
    } catch {
      // Cross-origin sheets cannot be read; the editor's own styles are same-origin.
    }
  }
  return css;
}

const dataUrls = new Map<string, Promise<string | null>>();
const DATA_URL_CACHE = 24;

/** A picture as a data URL, fetched once while pages that share it (logos, letterheads) are exported. */
function asDataUrl(src: string): Promise<string | null> {
  if (src.startsWith('data:')) return Promise.resolve(src);
  let hit = dataUrls.get(src);
  if (!hit) {
    if (dataUrls.size >= DATA_URL_CACHE) dataUrls.clear();
    hit = fetchDataUrl(src);
    dataUrls.set(src, hit);
  }
  return hit;
}

async function fetchDataUrl(src: string): Promise<string | null> {
  try {
    const blob = await (await fetch(src)).blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** A picture page background is a blob URL the SVG image could not read: it becomes a data URL, or goes when it cannot be read. */
async function inlineBackground(page: HTMLElement): Promise<void> {
  const css = page.style.background;
  const url = /url\(["']?([^"')]+)["']?\)/.exec(css)?.[1];
  if (!url || url.startsWith('data:')) return;
  const data = await asDataUrl(url);
  page.style.background = data ? css.replace(url, data) : css.replace(/url\([^)]*\)/, 'none');
}

/**
 * An SVG image cannot fetch anything, so pictures become data URLs and canvases (charts, metafiles)
 * become pictures of themselves.
 */
export async function inlineResources(page: HTMLElement, original: HTMLElement): Promise<void> {
  const sourceCanvases = Array.from(original.querySelectorAll('canvas'));
  Array.from(page.querySelectorAll('canvas')).forEach((c, i) => {
    const img = document.createElement('img');
    try {
      img.src = sourceCanvases[i]?.toDataURL() ?? '';
    } catch {
      img.src = '';
    }
    img.style.cssText = c.style.cssText;
    img.width = c.width;
    img.height = c.height;
    c.replaceWith(img);
  });
  await inlineBackground(page);
  await Promise.all(
    Array.from(page.querySelectorAll('img')).map(async img => {
      const src = img.getAttribute('src');
      if (!src) return;
      const data = await asDataUrl(src);
      if (data) img.setAttribute('src', data);
      else img.removeAttribute('src');
    })
  );
}

/** One page drawn onto a canvas through an SVG foreignObject, as JPEG bytes. */
export async function rasterize(
  page: ExportPage,
  frame: ExportFrame,
  css: string,
  quality = ImageQuality.High
): Promise<Uint8Array> {
  const { scale, jpeg } = QUALITY[quality];
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(page.width));
  svg.setAttribute('height', String(page.height));
  const fo = document.createElementNS(SVG_NS, 'foreignObject');
  fo.setAttribute('width', '100%');
  fo.setAttribute('height', '100%');
  const root = document.createElementNS(XHTML_NS, 'div') as HTMLElement;
  root.className = `${frame.className} dx-exporting`;
  root.setAttribute(
    'style',
    `${frame.style};position:relative;width:${page.width}px;height:${page.height}px;margin:0;overflow:hidden`
  );
  const style = document.createElementNS(XHTML_NS, 'style');
  style.textContent = css;
  page.el.style.position = 'absolute';
  page.el.style.left = '0';
  page.el.style.top = '0';
  page.el.style.boxShadow = 'none';
  root.append(style, page.el);
  fo.appendChild(root);
  svg.appendChild(fo);
  const markup = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(page.width * scale);
  canvas.height = Math.ceil(page.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d context unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, 'image/jpeg', jpeg)
  );
  if (!blob) throw new Error('page could not be encoded');
  return new Uint8Array(await blob.arrayBuffer());
}

/** A page's text in reading (logical) order, whitespace collapsed. */
export function pageText(el: HTMLElement): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** The picture of one page: resources inlined into the copy, then drawn. */
export async function pagePicture(
  page: ExportPage,
  frame: ExportFrame,
  css: string,
  quality = ImageQuality.High
): Promise<Uint8Array> {
  await inlineResources(page.el, page.source);
  return rasterize(page, frame, css, quality);
}
