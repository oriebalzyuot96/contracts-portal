import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  inject,
  input,
  OnDestroy,
  OnInit,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { TranslateModule } from '@ngx-translate/core';
import { InlineSvgComponent } from 'src/app/shared/components/ui/inline-svg/inline-svg.component';
import {
  READER_FONTS,
  READER_SIZES,
  READER_SPACINGS,
  READER_WIDTHS,
  READING_RULERS,
  ReadingRuler,
  ReaderSettings,
  stepSize,
} from 'src/app/core/services/appearance/contract-reading.models';
import { ContractReadingService } from 'src/app/core/services/appearance/contract-reading.service';
import { SHEET_THEME_SECTIONS } from 'src/app/core/services/appearance/sheet-theme.enums';
import { SheetThemeService } from 'src/app/core/services/appearance/sheet-theme.service';

type SheetMenuTab = 'look' | 'reading';

/**
 * The menu of page looks for the open contract, with a Reading tab of reading aids when that is
 * switched on. It renders no button of its own: a toolbar points its own button at `menu()` with
 * `matMenuTriggerFor`, so the trigger matches that toolbar.
 */
@Component({
  selector: 'dc-sheet-theme-menu',
  standalone: true,
  imports: [MatIcon, MatMenuModule, TranslateModule, InlineSvgComponent],
  templateUrl: './sheet-theme-menu.component.html',
  styleUrl: './sheet-theme-menu.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetThemeMenuComponent implements OnInit, OnDestroy {
  private readonly document = inject(DOCUMENT);
  protected readonly sheet = inject(SheetThemeService);
  protected readonly reading = inject(ContractReadingService);
  protected readonly sections = SHEET_THEME_SECTIONS;
  protected readonly tab = signal<SheetMenuTab>('look');
  protected readonly rulers = READING_RULERS;
  protected readonly rulerOff = ReadingRuler.Off;
  protected readonly sizes = READER_SIZES;
  protected readonly spacings = READER_SPACINGS;
  protected readonly fonts = READER_FONTS;
  protected readonly widths = READER_WIDTHS;

  /** Identifies the contract; left empty, the page address is used. */
  readonly sheetKey = input('');
  /** Shows the text settings of the contract's "Read as text" view. */
  readonly readerText = input(false);
  /** Quick buttons on the Reading tab; each shows only when the screen has that tool. */
  readonly readAloudOffered = input(false);
  readonly readAloudActive = input(false);
  readonly readerViewOffered = input(false);
  readonly textSettingsOffered = input(false);
  readonly readAloudRequested = output<void>();
  readonly readerViewRequested = output<void>();
  readonly textSettingsRequested = output<void>();
  /** The size steps also zoom the shown pages, where their text cannot be reset in place. */
  readonly pageZoomOffered = input(false);
  readonly zoomRequested = output<1 | -1>();
  readonly menu = viewChild.required(MatMenu);

  ngOnInit(): void {
    const { pathname, search } = this.document.location;
    this.sheet.open(this.sheetKey() || pathname + search);
    this.reading.open();
  }

  ngOnDestroy(): void {
    this.sheet.close();
    this.reading.close();
  }

  /** On a phone a choice closes the menu, as a tap on a menu does; elsewhere it stays open to compare. */
  protected keepOpen(event: Event): void {
    if (!this.document.defaultView?.matchMedia('(max-width: 575.98px)').matches)
      event.stopPropagation();
  }

  protected showTab(tab: SheetMenuTab, event: Event): void {
    event.stopPropagation();
    this.tab.set(tab);
  }

  /** Arrow keys move between the two tabs, as in any tab list. */
  protected moveTab(event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const next: SheetMenuTab = this.tab() === 'look' ? 'reading' : 'look';
    this.tab.set(event.key === 'Home' ? 'look' : event.key === 'End' ? 'reading' : next);
    this.document.getElementById(`dc-stm-tab-${this.tab()}`)?.focus();
  }

  protected bigger(step: 1 | -1): void {
    this.reading.setReader({ size: stepSize(this.reading.reader().size, step) });
    if (this.pageZoomOffered()) this.zoomRequested.emit(step);
  }

  /**
   * A font, spacing or line length choice. A drawn page cannot take it, so where the screen has
   * "Read as text" that view opens with the choice in place and the menu closes.
   */
  protected chooseText(change: Partial<ReaderSettings>, event: Event): void {
    this.reading.setReader(change);
    if (this.readerViewOffered()) this.readerViewRequested.emit();
    else this.keepOpen(event);
  }
}
