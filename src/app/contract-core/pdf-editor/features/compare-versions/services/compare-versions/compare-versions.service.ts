import { computed, inject, Injectable, signal } from '@angular/core';
import { checkUpload, UPLOAD_RULES } from '../../../../../../shared/utils/upload-check.util';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { PDF_COMPARE_LIBRARY } from '../../compare-library.adapter';
import { CompareVersionsError } from '../../compare-versions.error';
import type {
  CompareSettings,
  OpenDocumentMarks,
  PageBox,
  VersionChange,
  VersionComparison,
} from '../../../../types/compare-versions.types';
import { CompareFailure } from '../../../../enums/compare-versions-compare-failure.enum';
import { VersionSide } from '../../../../enums/compare-versions-version-side.enum';

const DEFAULT_SETTINGS: CompareSettings = {
  foldArabicVariants: true,
  ignoreCase: false,
  ignorePunctuation: false,
};

const NO_MARKS: OpenDocumentMarks = new Map();

/**
 * Compares the open document with another version of it, word by word, and keeps the place in
 * the list of changes. Both files stay in memory only while the comparison is shown.
 */
@Injectable()
export class CompareVersionsService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly library = inject(PDF_COMPARE_LIBRARY);

  private chosenBytes: Uint8Array | null = null;
  private openBytes: Uint8Array | null = null;
  private run = 0;

  private readonly statusState = signal(TaskStatus.Idle);
  private readonly failureState = signal<CompareFailure | null>(null);
  private readonly comparisonState = signal<VersionComparison | null>(null);
  private readonly fileNameState = signal('');
  private readonly chosenSideState = signal(VersionSide.Earlier);
  private readonly settingsState = signal(DEFAULT_SETTINGS);
  private readonly activeState = signal(-1);
  private readonly viewOpenState = signal(false);
  private readonly chosenModifiedState = signal<number | null>(null);

  readonly available = this.library !== null;
  readonly status = this.statusState.asReadonly();
  readonly failure = this.failureState.asReadonly();
  readonly comparison = this.comparisonState.asReadonly();
  readonly fileName = this.fileNameState.asReadonly();
  /** Which version the chosen file is; the open document is the other one. */
  readonly chosenSide = this.chosenSideState.asReadonly();
  readonly settings = this.settingsState.asReadonly();
  readonly activeIndex = this.activeState.asReadonly();
  readonly sideBySideOpen = this.viewOpenState.asReadonly();
  /** When the chosen file was last changed on the person's device (ms), when it says. */
  readonly chosenModified = this.chosenModifiedState.asReadonly();

  readonly openSide = computed(() =>
    this.chosenSideState() === VersionSide.Earlier ? VersionSide.Later : VersionSide.Earlier
  );
  readonly changes = computed<readonly VersionChange[]>(
    () => this.comparisonState()?.changes ?? []
  );
  readonly activeChange = computed<VersionChange | null>(
    () => this.changes()[this.activeState()] ?? null
  );
  /** The changed words of the open document, per page, in shown-page points. */
  readonly openDocumentMarks = computed<OpenDocumentMarks>(() => {
    const changes = this.changes();
    if (!changes.length) return NO_MARKS;
    const side = this.openSide();
    const marks = new Map<number, PageBox[]>();
    for (const change of changes) {
      for (const box of change[side]?.boxes ?? []) {
        const list = marks.get(box.pageIndex) ?? [];
        list.push(box);
        marks.set(box.pageIndex, list);
      }
    }
    return marks;
  });

  async compareWith(file: File): Promise<void> {
    this.reset();
    const run = this.run;
    this.fileNameState.set(file.name);
    this.chosenModifiedState.set(file.lastModified || null);
    const problem = await checkUpload(file, UPLOAD_RULES.pdf);
    if (run !== this.run) return;
    if (problem) {
      this.fail(problem === 'tooLarge' ? CompareFailure.TooLarge : CompareFailure.NotPdf);
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (run !== this.run) return;
    this.chosenBytes = bytes;
    await this.compare();
  }

  async setChosenSide(side: VersionSide): Promise<void> {
    if (side === this.chosenSideState()) return;
    this.chosenSideState.set(side);
    if (this.chosenBytes) await this.compare();
  }

  async updateSettings(change: Partial<CompareSettings>): Promise<void> {
    this.settingsState.update(settings => ({ ...settings, ...change }));
    if (this.chosenBytes) await this.compare();
  }

  select(index: number): void {
    const change = this.changes()[index];
    if (!change) return;
    this.activeState.set(index);
    const page = change[this.openSide()]?.pageIndex ?? this.openAnchorPage(change);
    if (page !== undefined) this.host.goToPage(page);
  }

  next(): void {
    const count = this.changes().length;
    if (count) this.select((this.activeState() + 1) % count);
  }

  previous(): void {
    const count = this.changes().length;
    if (count) this.select((Math.max(this.activeState(), 0) - 1 + count) % count);
  }

  openSideBySide(): void {
    if (this.comparisonState()) this.viewOpenState.set(true);
  }

  closeSideBySide(): void {
    this.viewOpenState.set(false);
  }

  /** The bytes of one version while a comparison is shown. */
  bytesOf(side: VersionSide): Uint8Array | null {
    return side === this.chosenSideState() ? this.chosenBytes : this.openBytes;
  }

  /** Forgets the comparison and both files. */
  reset(): void {
    this.run++;
    this.chosenBytes = null;
    this.openBytes = null;
    this.statusState.set(TaskStatus.Idle);
    this.failureState.set(null);
    this.comparisonState.set(null);
    this.fileNameState.set('');
    this.activeState.set(-1);
    this.viewOpenState.set(false);
  }

  private openAnchorPage(change: VersionChange): number | undefined {
    return change.anchorSide === this.openSide() ? change.anchor?.pageIndex : undefined;
  }

  private async compare(): Promise<void> {
    const run = ++this.run;
    const chosen = this.chosenBytes;
    if (!this.library || !chosen) return;
    this.statusState.set(TaskStatus.Working);
    this.failureState.set(null);
    this.comparisonState.set(null);
    this.activeState.set(-1);
    try {
      const open = await this.host.documentBytes();
      if (!open) throw new CompareVersionsError(CompareFailure.NoDocument);
      const chosenIsEarlier = this.chosenSideState() === VersionSide.Earlier;
      const comparison = await this.library.compare(
        chosenIsEarlier ? chosen : open,
        chosenIsEarlier ? open : chosen,
        this.settingsState()
      );
      if (run !== this.run) return;
      this.openBytes = open;
      this.comparisonState.set(comparison);
      this.statusState.set(TaskStatus.Done);
    } catch (error) {
      if (run !== this.run) return;
      this.chosenBytes = null;
      this.fail(error instanceof CompareVersionsError ? error.failure : CompareFailure.Unreadable);
    }
  }

  private fail(failure: CompareFailure): void {
    this.failureState.set(failure);
    this.statusState.set(TaskStatus.Failed);
  }
}
