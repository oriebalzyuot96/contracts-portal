import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  OnDestroy,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { InlineSvgComponent } from '../../../../../../shared/components/ui/inline-svg/inline-svg.component';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { suggestedSize } from '../../../../pdf-detect';
import { DetectedField } from '../../../../models/detected-field.model';
import { MENU_ADDABLE_TYPES } from '../../../../constants/menu.constants';
import { PdfMenuRecipient } from '../../../../models/menu-pdf-menu-recipient.model';
import { PdfEditorContext } from '../../../../services/context/pdf-context.service';
import { PdfEngine } from '../../../../services/engine/pdf-engine.service';
import { AnchorMatch } from '../../../../types/anchor-fields.types';
import { scanPages } from '../../anchor-match.util';
import { pickedIndexes, placeAroundPhrase } from '../../anchor-placement.util';
import { AnchorAlign } from '../../../../enums/anchor-fields-anchor-align.enum';
import { MatchPick } from '../../../../enums/anchor-fields-match-pick.enum';
import { ANCHOR_MATCH_LIMIT } from '../../../../constants/anchor-fields.constants';
import type { AnchorFieldsPlacement } from '../../../../models/anchor-fields-placement.model';

const SCAN_CHUNK = 20;
const TYPE_DELAY_MS = 300;
/**
 * "Add fields by phrase": finds a phrase page by page, previews every match and places one field of
 * the chosen type at the chosen spot around each checked match.
 */
@Component({
  selector: 'dc-pdf-anchor-fields-dialog',
  imports: [TranslateModule, InlineSvgComponent],
  templateUrl: './anchor-fields-dialog.component.html',
  styleUrl: './anchor-fields-dialog.component.scss',
  host: { '(document:keydown.escape)': 'close()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnchorFieldsDialogComponent implements OnDestroy {
  private readonly context = inject(PdfEditorContext);
  private readonly engine = inject(PdfEngine);

  readonly recipients = input<readonly PdfMenuRecipient[] | null>(null);
  readonly place = output<AnchorFieldsPlacement>();

  protected readonly open = this.context.anchorFieldsOpen;
  protected readonly aligns: readonly AnchorAlign[] = [
    AnchorAlign.TopStart,
    AnchorAlign.Top,
    AnchorAlign.TopEnd,
    AnchorAlign.Start,
    AnchorAlign.Center,
    AnchorAlign.End,
    AnchorAlign.BottomStart,
    AnchorAlign.Bottom,
    AnchorAlign.BottomEnd,
  ];
  protected readonly picks: readonly MatchPick[] = [MatchPick.All, MatchPick.First, MatchPick.Last];
  protected readonly types = computed(() => {
    const allowed = this.context.addableTypes();
    return MENU_ADDABLE_TYPES.filter(item => !allowed || allowed.has(item.type));
  });
  protected readonly choosable = computed(() => {
    const list = (this.recipients() ?? []).filter(r => r.movable !== false);
    return list.length > 1 ? list : [];
  });

  protected readonly phrase = signal('');
  protected readonly type = linkedSignal<FieldType>(
    () =>
      this.types().find(t => t.type === FieldType.Signature)?.type ??
      this.types()[0]?.type ??
      FieldType.Signature
  );
  protected readonly recipientKey = linkedSignal<string | null>(
    () => (this.open(), this.choosable().find(r => r.current)?.key ?? null)
  );
  protected readonly align = signal(AnchorAlign.End);
  protected readonly offsetX = signal(0);
  protected readonly offsetY = signal(0);
  protected readonly pick = signal(MatchPick.All);
  protected readonly matches = signal<readonly AnchorMatch[]>([]);
  protected readonly scanned = signal(0);
  protected readonly scanning = signal(false);
  private readonly overrides = linkedSignal<Map<number, boolean>>(
    () => (this.phrase(), this.pick(), new Map())
  );

  protected readonly pageCount = this.engine.pagesCount;
  protected readonly picked = computed(() => pickedIndexes(this.matches().length, this.pick()));
  protected readonly checkedCount = computed(
    () => this.matches().filter((_, index) => this.isChecked(index)).length
  );
  protected readonly capped = computed(() => this.matches().length >= ANCHOR_MATCH_LIMIT);

  private scanToken = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const open = this.open();
      const phrase = this.phrase().trim();
      untracked(() => {
        clearTimeout(this.timer);
        this.scanToken++;
        this.matches.set([]);
        this.scanned.set(0);
        this.scanning.set(false);
        if (open && phrase) this.timer = setTimeout(() => void this.scan(phrase), TYPE_DELAY_MS);
      });
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.scanToken++;
  }

  private async scan(phrase: string): Promise<void> {
    const token = ++this.scanToken;
    this.scanning.set(true);
    try {
      await scanPages({
        pages: this.engine.pagesCount(),
        phrase,
        textOf: page => this.engine.pageText(page),
        sizeOf: async page => {
          await this.engine.ensurePageSizes([page]);
          return this.engine.pageSize(page);
        },
        limit: ANCHOR_MATCH_LIMIT,
        chunk: SCAN_CHUNK,
        shouldStop: () => token !== this.scanToken,
        onMatches: (found, scanned) => {
          if (token !== this.scanToken) return;
          this.matches.update(list => [...list, ...found]);
          this.scanned.set(scanned);
        },
      });
    } finally {
      if (token === this.scanToken) this.scanning.set(false);
    }
  }

  protected isChecked(index: number): boolean {
    return this.overrides().get(index) ?? this.picked().has(index);
  }

  protected toggle(index: number): void {
    const next = new Map(this.overrides());
    next.set(index, !this.isChecked(index));
    this.overrides.set(next);
  }

  protected offsetOf(event: Event, axis: 'x' | 'y'): void {
    const value = Number.parseFloat((event.target as HTMLInputElement).value);
    (axis === 'x' ? this.offsetX : this.offsetY).set(Number.isFinite(value) ? value : 0);
  }

  protected async apply(): Promise<void> {
    const chosen = this.matches().filter((_, index) => this.isChecked(index));
    if (!chosen.length) return;
    await this.engine.ensurePageSizes([...new Set(chosen.map(match => match.page))]);
    const field = suggestedSize(this.type());
    const fields: DetectedField[] = [];
    for (const match of chosen) {
      const page = this.engine.pageSize(match.page);
      if (!page) continue;
      fields.push({
        page: match.page,
        type: this.type(),
        label: this.phrase().trim().slice(0, 40),
        ...placeAroundPhrase(
          match.box,
          this.align(),
          { x: this.offsetX(), y: this.offsetY() },
          field,
          page,
          match.rtl
        ),
      });
    }
    this.close();
    if (fields.length) this.place.emit({ recipientKey: this.recipientKey(), fields });
  }

  protected close(): void {
    if (this.open()) this.open.set(false);
  }
}
