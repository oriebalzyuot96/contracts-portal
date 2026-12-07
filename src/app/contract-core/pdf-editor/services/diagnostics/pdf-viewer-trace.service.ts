import { Injectable, NgZone, inject } from '@angular/core';
import { Subject } from 'rxjs';
import { isAppleMobile } from 'src/app/shared/utils/is-apple-mobile';
import type { PdfTraceAction } from '../../enums/viewer-trace-action.enum';
import { PdfTraceAlert } from '../../enums/viewer-trace-alert.enum';
import { PdfTraceKind } from '../../enums/viewer-trace-kind.enum';
import type {
  PdfTraceData,
  PdfTraceEvent,
  PdfTraceHeader,
  PdfTraceSink,
} from '../../models/viewer-trace.model';
import {
  formatTrace,
  formatTraceSummary,
  lastCanvasUse,
  lastTraceAction,
  pushTrace,
  recentTraceLines,
  redactTraceData,
  traceAlertFor,
  traceDevice,
  traceEnabledFor,
  traceErrorText,
} from '../../pdf-viewer-trace';

export interface PdfTraceAlertState {
  alert: PdfTraceAlert;
  /** 1-based page the alert is about, when it is about one. */
  page: number | null;
  /** The action recorded last before the alert. */
  after: string | null;
  /** The error or the canvas problem itself, already stripped of personal data. */
  detail: string;
}

/**
 * Keeps the last events of the signing viewer (reveals, page drawings, canvas memory, errors) so a
 * blank page on a phone can be explained from the phone itself. It listens to nothing and keeps
 * nothing until `start` turns it on, and it runs no timer of its own.
 */
@Injectable({ providedIn: 'root' })
export class PdfViewerTraceService implements PdfTraceSink {
  private readonly zone = inject(NgZone);

  /** Emits each alert as it happens, so two alerts in one turn are both seen. */
  readonly alerts = new Subject<PdfTraceAlertState>();

  private events: PdfTraceEvent[] = [];
  private active = false;
  private startedAt = 0;
  private pages = 0;

  /** Set by the viewer on screen: looks at the pages in view once an action has settled. */
  afterAction: (() => void) | null = null;

  private readonly onError = (event: ErrorEvent): void =>
    this.record(PdfTraceKind.WindowError, {
      message: traceErrorText(event.error ?? event.message),
    });
  private readonly onRejection = (event: PromiseRejectionEvent): void =>
    this.record(PdfTraceKind.Rejection, { message: traceErrorText(event.reason) });

  get enabled(): boolean {
    return this.active;
  }

  /** Turns the trace on where it applies: Apple mobile, or an address carrying `trace=1`. */
  start(): void {
    if (this.active || typeof window === 'undefined') return;
    if (!traceEnabledFor(window.location.search, isAppleMobile())) return;
    this.active = true;
    this.startedAt = performance.now();
    this.zone.runOutsideAngular(() => {
      window.addEventListener('error', this.onError);
      window.addEventListener('unhandledrejection', this.onRejection);
    });
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    window.removeEventListener('error', this.onError);
    window.removeEventListener('unhandledrejection', this.onRejection);
    this.events = [];
    this.afterAction = null;
  }

  /** Records what was just done, then has the viewer report the pages in view once it settled. */
  action(name: PdfTraceAction, data: PdfTraceData = {}): void {
    if (!this.active) return;
    this.record(PdfTraceKind.Action, { name, ...data });
    this.afterAction?.();
  }

  record(kind: PdfTraceKind, data: PdfTraceData = {}): void {
    if (!this.active) return;
    const clean = redactTraceData(data);
    if (kind === PdfTraceKind.Document && typeof clean['pages'] === 'number') {
      this.pages = clean['pages'];
    }
    this.events = pushTrace(this.events, {
      at: performance.now() - this.startedAt,
      kind,
      data: clean,
    });
    const alert = traceAlertFor(kind, clean);
    if (!alert) return;
    const page = typeof clean['page'] === 'number' ? clean['page'] : null;
    const after = lastTraceAction(this.events);
    const detail = String(clean['message'] ?? clean['problem'] ?? '');
    this.zone.run(() => this.alerts.next({ alert, page, after, detail }));
  }

  private header(): PdfTraceHeader {
    const view = window.visualViewport;
    return {
      ...traceDevice(navigator.userAgent, isAppleMobile()),
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      visualScale: Math.round((view?.scale ?? 1) * 100) / 100,
      devicePixelRatio: window.devicePixelRatio || 1,
      pages: this.pages,
    };
  }

  /** The trace as text: device family, system version, viewport and the events. It holds no personal data. */
  text(): string {
    return formatTrace(this.header(), this.events);
  }

  /** Device, viewport, pixel ratio, page count and canvas memory on one line. */
  summaryLine(): string {
    return formatTraceSummary(this.header(), lastCanvasUse(this.events));
  }

  /** The newest events as lines, oldest first. */
  recentLines(count: number): string[] {
    return recentTraceLines(this.events, count);
  }

  /** Copies `text`, the trace by default; false when the browser refused. */
  async copy(text: string = this.text()): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return this.copyThroughSelection(text);
    }
  }

  /** Browsers without the clipboard API, or pages it is blocked on, still copy a selected text. */
  private copyThroughSelection(text: string): boolean {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}
