import { computed, inject, Injectable, signal } from '@angular/core';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { MeasureMode } from '../../../../enums/measure-mode.enum';
import { MeasureUnit } from '../../../../enums/measure-unit.enum';
import type { MeasurePoint, MeasureReading, Measurement, MeasureScale } from '../../../../types/measure.types';
import {
  pathLength,
  readingOf,
  scaleFromKnownLength,
  snapToAxis,
  snapToNearest,
  textEndPoints,
} from '../../measure.util';
import type { PendingScale } from '../../../../models/measure-pending-scale.model';
/**
 * Measuring on the pages: the clicks so far, the finished measurements and the drawing's scale. All
 * of it is temporary: closing the tool forgets everything. Points are in page points from the shown
 * page's top-left corner, so a measurement stays put when the pages are zoomed.
 */
@Injectable()
export class MeasureService {
  private readonly host = inject(PDF_FEATURE_HOST);

  readonly mode = signal(MeasureMode.Distance);
  readonly unit = signal(MeasureUnit.Centimetre);
  readonly snap = signal(true);
  readonly scale = signal<MeasureScale | null>(null);
  readonly measurements = signal<readonly Measurement[]>([]);
  readonly draftPage = signal<number | null>(null);
  readonly draft = signal<readonly MeasurePoint[]>([]);
  readonly hover = signal<MeasurePoint | null>(null);
  readonly pendingScale = signal<PendingScale | null>(null);
  readonly scaleInvalid = signal(false);
  private readonly userUnits = signal<ReadonlyMap<number, number>>(new Map());
  private readonly textEnds = new Map<number, readonly MeasurePoint[]>();
  private nextId = 1;

  readonly lang = this.host.lang;
  /** Every point of the unfinished measurement, with the pointer as its last point. */
  readonly drafting = computed(() => {
    const hover = this.hover();
    const draft = this.draft();
    return hover && draft.length ? [...draft, hover] : draft;
  });
  /** The unfinished measurement as it stands, for the live readout. */
  readonly live = computed<MeasureReading | null>(() => {
    const page = this.draftPage();
    if (page === null) return null;
    const mode = this.mode();
    const points = this.drafting();
    return readingOf(mode, points, this.unit(), this.userUnitOf(page), this.scalableScale(mode));
  });
  readonly readings = computed(() =>
    this.measurements().map(measurement => ({
      measurement,
      reading: readingOf(
        measurement.mode,
        measurement.points,
        this.unit(),
        this.userUnitOf(measurement.page),
        this.scale()
      ),
    }))
  );
  /** Polyline needs the Finish button or Enter; the other modes finish by themselves. */
  readonly canFinish = computed(
    () => this.mode() === MeasureMode.Polyline && this.draft().length > 1
  );

  userUnitOf(page: number): number {
    return this.userUnits().get(page) ?? 1;
  }

  /** The scale does not apply while the line that sets it is being drawn. */
  private scalableScale(mode: MeasureMode): MeasureScale | null {
    return mode === MeasureMode.Calibrate ? null : this.scale();
  }

  /** Reads the pages' /UserUnit, so a page declared larger than 1/72 inch per unit measures right. */
  async loadUserUnits(): Promise<void> {
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) return;
      const { PdfDocument } = await import('@contract-core/pdf-library');
      const doc = await PdfDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
      const units = new Map<number, number>();
      doc.getPages().forEach((page, index) => {
        const unit = page.node.number('UserUnit');
        if (unit && unit > 0 && unit !== 1) units.set(index, unit);
      });
      this.userUnits.set(units);
    } catch {
      this.userUnits.set(new Map());
    }
  }

  setMode(mode: MeasureMode): void {
    if (mode === this.mode()) return;
    this.mode.set(mode);
    this.discardDraft();
    this.pendingScale.set(null);
  }

  /** Where a click lands: pulled to a nearby text end, or onto the axis of the previous point. */
  resolve(page: number, raw: MeasurePoint): MeasurePoint {
    if (!this.snap()) return raw;
    void this.loadTextEnds(page);
    const ends = this.textEnds.get(page) ?? [];
    const nearest = snapToNearest(raw, ends);
    if (nearest !== raw) return nearest;
    const previous = this.draftPage() === page ? this.draft()[this.draft().length - 1] : undefined;
    return previous ? snapToAxis(previous, raw) : raw;
  }

  private async loadTextEnds(page: number): Promise<void> {
    if (this.textEnds.has(page)) return;
    this.textEnds.set(page, []);
    try {
      this.textEnds.set(page, textEndPoints(await this.host.fallbackPageText(page)));
    } catch {
      this.textEnds.set(page, []);
    }
  }

  /** Follows the pointer while a measurement is under way. */
  move(page: number, raw: MeasurePoint): void {
    if (this.draftPage() !== page || !this.draft().length) return;
    this.hover.set(this.resolve(page, raw));
  }

  /** A click or tap on a page. */
  place(page: number, raw: MeasurePoint): void {
    if (this.pendingScale()) return;
    const point = this.resolve(page, raw);
    if (this.draftPage() !== page) {
      this.draftPage.set(page);
      this.draft.set([point]);
      this.hover.set(null);
      return;
    }
    const points = [...this.draft(), point];
    this.draft.set(points);
    this.hover.set(null);
    if (this.mode() !== MeasureMode.Polyline && points.length === 2) this.complete(page, points);
  }

  /** Ends a polyline at its last point. */
  finish(): void {
    const page = this.draftPage();
    if (page !== null && this.canFinish()) this.complete(page, this.draft());
  }

  /** Takes the last point back. */
  undoPoint(): void {
    const points = this.draft().slice(0, -1);
    this.draft.set(points);
    this.hover.set(null);
    if (!points.length) this.draftPage.set(null);
  }

  /** Esc: drops the unfinished measurement (or the scale question); true when there was one. */
  cancel(): boolean {
    if (this.pendingScale()) {
      this.pendingScale.set(null);
      this.scaleInvalid.set(false);
      return true;
    }
    if (this.draftPage() === null) return false;
    this.discardDraft();
    return true;
  }

  clear(): void {
    this.discardDraft();
    this.measurements.set([]);
    this.pendingScale.set(null);
  }

  /** Forgets everything, as when the tool is closed. */
  reset(): void {
    this.clear();
    this.scale.set(null);
    this.scaleInvalid.set(false);
  }

  /** The drawn line stands for `real` in `unit`: later measurements are worked out from it. */
  applyScale(real: number | null, unit: MeasureUnit): boolean {
    const pending = this.pendingScale();
    if (!pending) return false;
    const scale =
      real === null
        ? null
        : scaleFromKnownLength(pending.paperPoints, real, unit, this.userUnitOf(pending.page));
    this.scaleInvalid.set(!scale);
    if (!scale) return false;
    this.scale.set(scale);
    this.pendingScale.set(null);
    this.mode.set(MeasureMode.Distance);
    return true;
  }

  resetScale(): void {
    this.scale.set(null);
  }

  private complete(page: number, points: readonly MeasurePoint[]): void {
    const mode = this.mode();
    if (mode === MeasureMode.Calibrate) {
      this.pendingScale.set({ page, paperPoints: pathLength(points), points });
    } else if (!this.repeatsLast(mode, page, points)) {
      this.measurements.update(list => [...list, { id: this.nextId++, mode, page, points }]);
    }
    this.discardDraft();
  }

  /** The same measurement as the last one, as a second Finish or a double click would add. */
  private repeatsLast(mode: MeasureMode, page: number, points: readonly MeasurePoint[]): boolean {
    const last = this.measurements().at(-1);
    return (
      !!last &&
      last.mode === mode &&
      last.page === page &&
      last.points.length === points.length &&
      last.points.every((point, i) => point.x === points[i].x && point.y === points[i].y)
    );
  }

  private discardDraft(): void {
    this.draft.set([]);
    this.draftPage.set(null);
    this.hover.set(null);
  }
}
