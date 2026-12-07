import { computed, inject, Injectable, NgZone, signal } from '@angular/core';
import {
  PdfOperationKind,
  PdfOperationResultKind,
  type PdfInfo,
  type PdfOperation,
  type PdfOperationResult,
} from '@contract-core/pdf-library';
import { ScheduleSlot } from '../../../../../word/core/utils/schedule.util';
import type { ExportBackgroundRunner } from '../../../../types/export-options.types';
import type { BackgroundJob, PdfWorkerPort } from '../../../../types/background-save.types';
import { BackgroundJobKind } from '../../../../enums/background-save-background-job-kind.enum';
import { BackgroundJobState } from '../../../../enums/background-save-background-job-state.enum';
import { BackgroundJobCancelledError } from '../../pdf-worker.adapter';
import { BACKGROUND_THRESHOLDS, PDF_WORKER_PORTS } from '../../../../constants/background-save.constants';
import { JOB_NOTICE_MS } from '../../../../constants/background-save-2.constants';
/**
 * Whole-file work on large documents (load, save, copy pages), run in the PDF library's Web
 * Worker so the editor stays responsive, with a job to show and a way to cancel. A small document
 * runs inline without a job. Where workers are missing, or the worker fails, the same work runs
 * on the main thread and the job says so.
 */
@Injectable()
export class BackgroundSaveService implements ExportBackgroundRunner {
  private readonly ports = inject(PDF_WORKER_PORTS);
  private readonly zone = inject(NgZone);
  private readonly clearSlot = new ScheduleSlot();
  private nextId = 1;
  private running: { id: number; port: PdfWorkerPort | null; cancelled: boolean } | null = null;

  readonly job = signal<BackgroundJob | null>(null);
  readonly busy = computed(() => this.job()?.state === BackgroundJobState.Running);

  /** Whether a document this large has its whole-file work moved off the main thread. */
  isLarge(bytes: Uint8Array, pages = 0): boolean {
    return bytes.length >= BACKGROUND_THRESHOLDS.bytes || pages >= BACKGROUND_THRESHOLDS.pages;
  }

  shouldRun(bytes: Uint8Array): boolean {
    return bytes.length >= BACKGROUND_THRESHOLDS.bytes;
  }

  /** Reads a document's page count, sizes and title. */
  async load(bytes: Uint8Array, pages = 0): Promise<PdfInfo> {
    const result = await this.run(
      BackgroundJobKind.Load,
      { op: PdfOperationKind.Info, bytes },
      this.isLarge(bytes, pages)
    );
    if (result.kind !== PdfOperationResultKind.Info) throw new Error('Unexpected result');
    return result.info;
  }

  /** Rewrites a document compactly. */
  async save(bytes: Uint8Array, pages = 0): Promise<Uint8Array> {
    return this.bytesOf(
      await this.run(
        BackgroundJobKind.Save,
        { op: PdfOperationKind.Optimize, bytes },
        this.isLarge(bytes, pages)
      )
    );
  }

  optimize(bytes: Uint8Array): Promise<Uint8Array> {
    return this.save(bytes);
  }

  /** A new document with the chosen pages (0-based) of `bytes`. */
  async copy(bytes: Uint8Array, pageIndices: readonly number[], pages = 0): Promise<Uint8Array> {
    return this.bytesOf(
      await this.run(
        BackgroundJobKind.Copy,
        { op: PdfOperationKind.Extract, bytes, pages: pageIndices },
        this.isLarge(bytes, pages)
      )
    );
  }

  /** Stops the running job: the worker is shut down, or an inline run's result is dropped. */
  cancel(): void {
    const running = this.running;
    if (!running || running.cancelled) return;
    running.cancelled = true;
    running.port?.terminate();
    this.finish(running.id, BackgroundJobState.Cancelled);
  }

  dismiss(): void {
    if (!this.busy()) this.job.set(null);
  }

  private bytesOf(result: PdfOperationResult): Uint8Array {
    if (result.kind !== PdfOperationResultKind.Bytes) throw new Error('Unexpected result');
    return result.bytes;
  }

  private async run(
    kind: BackgroundJobKind,
    request: PdfOperation,
    large: boolean
  ): Promise<PdfOperationResult> {
    if (!large) return this.ports.inline().run(request);
    const id = this.nextId++;
    const worker = this.ports.worker();
    const running = { id, port: worker, cancelled: false };
    this.running = running;
    this.clearSlot.cancel();
    this.job.set({
      id,
      kind,
      state: BackgroundJobState.Running,
      inWorker: !!worker,
      progress: null,
      startedAt: Date.now(),
    });
    const onProgress = (share: number): void => {
      if (running.cancelled || this.job()?.id !== id) return;
      this.job.update(job => job && { ...job, progress: Math.min(1, Math.max(0, share)) });
    };
    try {
      let result: PdfOperationResult;
      if (worker) {
        try {
          // The worker takes the buffers it is sent, so it gets copies and the originals stay
          // usable for the main-thread fallback.
          result = await worker.run(copyOf(request), onProgress);
          worker.terminate();
        } catch {
          if (running.cancelled) throw new BackgroundJobCancelledError();
          worker.terminate();
          running.port = null;
          this.job.update(job => job && { ...job, inWorker: false });
          result = await this.ports.inline().run(request);
        }
      } else {
        result = await this.ports.inline().run(request);
      }
      if (running.cancelled) throw new BackgroundJobCancelledError();
      this.finish(id, BackgroundJobState.Done);
      return result;
    } catch (error) {
      if (running.cancelled) throw new BackgroundJobCancelledError();
      this.finish(id, BackgroundJobState.Failed);
      throw error;
    }
  }

  private finish(id: number, state: BackgroundJobState): void {
    if (this.running?.id === id) this.running = null;
    if (this.job()?.id !== id || this.job()?.state !== BackgroundJobState.Running) return;
    this.job.update(job => job && { ...job, state });
    // Outside the zone, so the notice's timeout does not hold the app unstable while it shows.
    this.zone.runOutsideAngular(() =>
      this.clearSlot.after(() => {
        if (this.job()?.id === id) this.job.set(null);
      }, JOB_NOTICE_MS)
    );
  }
}

function copyOf(request: PdfOperation): PdfOperation {
  if (request.op === PdfOperationKind.Merge) {
    return {
      ...request,
      files: request.files.map(file => ({ ...file, bytes: file.bytes.slice() })),
    };
  }
  return { ...request, bytes: request.bytes.slice() };
}
