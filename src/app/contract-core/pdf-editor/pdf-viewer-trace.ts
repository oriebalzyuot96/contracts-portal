import { PdfTraceAlert } from './enums/viewer-trace-alert.enum';
import { PdfTraceKind } from './enums/viewer-trace-kind.enum';
import type {
  PdfTraceData,
  PdfTraceDevice,
  PdfTraceEvent,
  PdfTraceHeader,
} from './models/viewer-trace.model';

export const TRACE_LIMIT = 40;
const TEXT_LIMIT = 160;
/** Browser noise that says nothing about a blank page. */
const IGNORED_ERRORS = /ResizeObserver loop|^Script error\.?$/i;

/** Adds an event, dropping the oldest ones past the limit. */
export function pushTrace(
  events: readonly PdfTraceEvent[],
  event: PdfTraceEvent,
  limit = TRACE_LIMIT
): PdfTraceEvent[] {
  return [...events, event].slice(-Math.max(1, limit));
}

/**
 * Takes out of a message everything that could name a person, a contract or a session: addresses
 * (with their query strings), e-mails, identifiers, tokens and long numbers. What is left is cut short.
 */
export function redactTraceText(text: string): string {
  return text
    .replace(/\b(?:[a-z][a-z0-9+.-]*:\/\/|blob:|data:)\S+/gi, '[url]')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/(?=[A-Za-z0-9_\-+/=]*\d)[A-Za-z0-9_\-+/=]{24,}/g, '[token]')
    .replace(/\d{5,}/g, '[number]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, TEXT_LIMIT);
}

export function redactTraceData(data: PdfTraceData): PdfTraceData {
  const clean: PdfTraceData = {};
  for (const [key, value] of Object.entries(data)) {
    clean[key] = typeof value === 'string' ? redactTraceText(value) : value;
  }
  return clean;
}

/** The message of whatever was thrown, without the stack (which carries script addresses). */
export function traceErrorText(error: unknown): string {
  if (error instanceof Error) return redactTraceText(`${error.name}: ${error.message}`);
  if (typeof error === 'string') return redactTraceText(error);
  return 'unknown error';
}

/** The device family, system version and browser, read from the user agent; nothing else of it is kept. */
export function traceDevice(userAgent: string, isAppleMobile: boolean): PdfTraceDevice {
  const device = /iPhone/.test(userAgent)
    ? 'iPhone'
    : /iPod/.test(userAgent)
      ? 'iPod'
      : /iPad/.test(userAgent) || isAppleMobile
        ? 'iPad'
        : /Android/.test(userAgent)
          ? 'Android'
          : 'desktop';
  const ios = /OS (\d+(?:_\d+){0,2}) like Mac OS X/.exec(userAgent);
  const android = /Android (\d+(?:\.\d+)*)/.exec(userAgent);
  const system = ios
    ? `iOS ${ios[1].replace(/_/g, '.')}`
    : android
      ? `Android ${android[1]}`
      : isAppleMobile
        ? 'iPadOS'
        : 'other';
  const browser = /CriOS|Chrome\//.test(userAgent)
    ? 'Chrome'
    : /FxiOS|Firefox\//.test(userAgent)
      ? 'Firefox'
      : /EdgiOS|Edg\//.test(userAgent)
        ? 'Edge'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'other';
  return { device, system, browser };
}

/** On for Apple mobile, and anywhere the address carries `trace=1`. */
export function traceEnabledFor(search: string, isAppleMobile: boolean): boolean {
  return isAppleMobile || new URLSearchParams(search).get('trace') === '1';
}

/** The alert an event raises, or null when it is only recorded. */
export function traceAlertFor(kind: PdfTraceKind, data: PdfTraceData): PdfTraceAlert | null {
  if (kind === PdfTraceKind.RenderFailed) return PdfTraceAlert.RenderError;
  if (kind === PdfTraceKind.Watchdog)
    return data['alert'] === true ? PdfTraceAlert.BlankPage : null;
  if (kind === PdfTraceKind.WindowError || kind === PdfTraceKind.Rejection) {
    return IGNORED_ERRORS.test(String(data['message'] ?? '')) ? null : PdfTraceAlert.PageError;
  }
  return null;
}

/** The action recorded last before the end of the list: what came before an error. */
export function lastTraceAction(events: readonly PdfTraceEvent[]): string | null {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (event.kind === PdfTraceKind.Action) return String(event.data['name'] ?? '') || null;
  }
  return null;
}

/** One event as a line: the time since the trace started, its kind and its data. */
export function formatTraceEvent(event: PdfTraceEvent): string {
  const data = Object.entries(event.data)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ');
  return `+${Math.round(event.at)}ms ${event.kind}${data ? ` ${data}` : ''}`;
}

/** The trace as plain text for support: the device lines, then one line per event. */
export function formatTrace(header: PdfTraceHeader, events: readonly PdfTraceEvent[]): string {
  const lines = [
    `last action: ${lastTraceAction(events) ?? 'none'}`,
    `device: ${header.device} / ${header.system} / ${header.browser}`,
    `viewport: ${header.viewport} visual-scale ${header.visualScale} dpr ${header.devicePixelRatio}`,
    `pages: ${header.pages}`,
    `events: ${events.length}`,
  ];
  for (const event of events) lines.push(formatTraceEvent(event));
  return lines.join('\n');
}

/** The newest `count` events, oldest first, as lines. */
export function recentTraceLines(events: readonly PdfTraceEvent[], count: number): string[] {
  return count > 0 ? events.slice(-count).map(formatTraceEvent) : [];
}

/** The canvases and the megabytes they held at the last event that measured them. */
export function lastCanvasUse(
  events: readonly PdfTraceEvent[]
): { canvases: number; megabytes: number } | null {
  for (let index = events.length - 1; index >= 0; index--) {
    const { canvases, megabytes } = events[index].data;
    if (typeof canvases === 'number' && typeof megabytes === 'number') {
      return { canvases, megabytes };
    }
  }
  return null;
}

/** One line for a screenshot: device, viewport, pixel ratio, page count and canvas memory. */
export function formatTraceSummary(
  header: PdfTraceHeader,
  canvasUse: { canvases: number; megabytes: number } | null
): string {
  const parts = [
    `${header.device} / ${header.system} / ${header.browser}`,
    `viewport ${header.viewport}`,
    `dpr ${header.devicePixelRatio}`,
  ];
  if (header.pages > 0) parts.push(`pages ${header.pages}`);
  if (canvasUse) parts.push(`canvases ${canvasUse.canvases} (~${canvasUse.megabytes} MB)`);
  return parts.join(' | ');
}
