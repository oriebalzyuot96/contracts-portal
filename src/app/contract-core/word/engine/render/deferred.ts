/**
 * Pictures that need drawing before they can be shown (charts, SmartArt, EMF, WMF, TIFF).
 *
 * The parser stores a `dx-deferred:` key as the object's src. The view asks for the image when it
 * first draws the object; the work runs a couple of objects at a time off the input path, once per
 * object, pictures on the page in view first, and every <img> waiting for that key is updated when
 * the image is ready.
 */
import { scheduleAfter } from '../../core/utils/schedule.util';

/** Draws the picture for a box of the given CSS pixel size; null keeps the placeholder. */
export type Producer = (widthPx: number, heightPx: number) => Promise<Blob | null>;

enum Status {
  Idle = 'idle',
  Queued = 'queued',
  Done = 'done',
  Failed = 'failed',
}

interface Entry {
  producer: Producer;
  status: Status;
  url: string | null;
  blob: Blob | null;
  width: number;
  height: number;
}

const PREFIX = 'dx-deferred:';
/** Pictures drawn at the same time. */
const MAX_RUNNING = 2;
const entries = new Map<string, Entry>();
const queue: string[] = [];
/** The <img> elements showing each queued key; dropped when the key is drawn. */
const waiting = new Map<string, Set<HTMLImageElement>>();
let running = 0;
let counter = 0;

export function deferredSource(producer: Producer): string {
  const key = `${PREFIX}${++counter}`;
  entries.set(key, { producer, status: Status.Idle, url: null, blob: null, width: 0, height: 0 });
  return key;
}

export function isDeferred(src: string | null | undefined): src is string {
  return !!src && src.startsWith(PREFIX);
}

/** The ready image URL, or null while it is drawing or when it could not be drawn. */
export function deferredUrl(src: string): string | null {
  return entries.get(src)?.url ?? null;
}

/** Draws a deferred picture now, for an export, without touching what the page shows. */
export async function drawDeferred(src: string, widthPx: number, heightPx: number): Promise<Blob | null> {
  const e = entries.get(src);
  if (!e) return null;
  if (e.blob) return e.blob;
  return e.producer(widthPx, heightPx).catch(() => null);
}

/** Display URL of a deferred picture, drawing it now when a CSS background or export cannot wait. */
export async function realizeDeferred(
  src: string,
  widthPx: number,
  heightPx: number
): Promise<string | null> {
  const e = entries.get(src);
  if (!e) return null;
  if (e.url) return e.url;
  const blob = await drawDeferred(src, widthPx, heightPx);
  if (!blob || entries.get(src) !== e) return null;
  e.blob = blob;
  e.url = URL.createObjectURL(blob);
  e.status = Status.Done;
  return e.url;
}

/** Points an <img> at a deferred picture and starts drawing it if needed. */
export function bindDeferred(img: HTMLImageElement, src: string, widthPx: number, heightPx: number) {
  const e = entries.get(src);
  img.dataset['deferred'] = src;
  if (e?.url) {
    img.src = e.url;
    img.dataset['ready'] = '1';
    return;
  }
  img.classList.add('dx-missing');
  if (e?.status === Status.Failed) img.dataset['failed'] = '1';
  if (!e || (e.status !== Status.Idle && e.status !== Status.Queued)) return;
  watch(src, img);
  if (e.status !== Status.Idle) return;
  e.status = Status.Queued;
  e.width = widthPx;
  e.height = heightPx;
  queue.push(src);
  pump();
}

/**
 * A copy of a bound <img> (such as a page thumbnail) is updated with the original when its picture
 * is ready; copies are not bound themselves, so each one is handed in here.
 */
export function watchDeferred(img: HTMLImageElement) {
  const src = img.dataset['deferred'];
  if (src && entries.get(src)?.status === Status.Queued) watch(src, img);
}

function watch(src: string, img: HTMLImageElement) {
  const list = waiting.get(src);
  if (list) list.add(img);
  else waiting.set(src, new Set([img]));
}

/** Revokes the images of a closed document. */
export function releaseDeferred(keys: string[]) {
  for (const k of keys) {
    const e = entries.get(k);
    if (e?.url) URL.revokeObjectURL(e.url);
    entries.delete(k);
    waiting.delete(k);
  }
}

function pump() {
  while (running < MAX_RUNNING && queue.length) {
    running++;
    // A macrotask, so the frame that asked for the picture paints first.
    scheduleAfter(() => void runNext(), 0);
  }
}

/** The next key to draw: the first one shown on the page, else the oldest. */
function nextKey(): string | undefined {
  const at = queue.findIndex(k => {
    for (const img of waiting.get(k) ?? []) if (img.isConnected) return true;
    return false;
  });
  return queue.splice(at < 0 ? 0 : at, 1)[0];
}

async function runNext() {
  const key = nextKey();
  const e = key ? entries.get(key) : undefined;
  if (key && e) {
    let blob: Blob | null = null;
    try {
      blob = await e.producer(e.width, e.height);
    } catch {
      blob = null;
    }
    if (entries.get(key) === e) {
      e.blob = blob;
      e.url = blob ? URL.createObjectURL(blob) : null;
      e.status = blob ? Status.Done : Status.Failed;
      const imgs = waiting.get(key);
      waiting.delete(key);
      for (const img of imgs ?? []) {
        if (img.dataset['deferred'] !== key) continue;
        if (e.url) {
          img.src = e.url;
          img.classList.remove('dx-missing');
          img.dataset['ready'] = '1';
        } else img.dataset['failed'] = '1';
      }
    }
  }
  running--;
  pump();
}
