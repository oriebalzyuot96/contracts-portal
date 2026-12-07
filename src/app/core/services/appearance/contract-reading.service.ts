import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { AppDisplayService } from './app-display.service';
import { APPEARANCE_FEATURES } from './appearance-features';
import { appearanceStorage } from './appearance-storage';
import { ReadingSpacing, parseEnum } from './appearance.enums';
import {
  CONTRACT_READING_STORAGE_KEY,
  ContractReadingSettings,
  READER_DEFAULTS,
  ReaderSettings,
  ReadingRuler,
  readerSettingsFrom,
} from './contract-reading.models';

const RULER_CLASS = 'dc-reading-ruler';

/**
 * Reading aids for an open contract, chosen in the page look menu's Reading tab: a ruler that
 * follows the pointer, underlined links in the contract, and how "Read as text" sets the text.
 * They apply while a contract screen is open and are kept for every contract.
 */
@Injectable({ providedIn: 'root' })
export class ContractReadingService {
  private readonly document = inject(DOCUMENT);
  private readonly display = inject(AppDisplayService);
  readonly enabled = inject(APPEARANCE_FEATURES).contractReading;

  private readonly settings = signal<ContractReadingSettings>(this.read());
  readonly ruler = computed(() => this.settings().ruler);
  readonly underlineLinks = computed(() => this.settings().underlineLinks);
  /** The reader's own text settings, or the accessibility panel's while they have none. */
  readonly reader = computed(() => this.settings().reader ?? this.panelDefaults());
  readonly readerFollowsPanel = computed(() => this.settings().reader === null);

  private readonly screens = signal(0);
  /** The ruler is on and a contract screen is open, so a way to put it away is shown. */
  readonly rulerShown = computed(() => this.screens() > 0 && this.ruler() !== ReadingRuler.Off);
  private rulerElement: HTMLElement | null = null;
  private readonly onPointerMove = (event: PointerEvent): void => this.moveRuler(event);
  private readonly onPointerLeave = (): void => this.rulerElement?.classList.remove('is-shown');
  /** Escape puts the ruler away, unless a menu or dialog is open to take it first. */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (this.document.querySelector('.cdk-overlay-pane, [aria-modal=true]')) return;
    this.setRuler(ReadingRuler.Off);
  };

  open(): void {
    if (!this.enabled) return;
    this.screens.update(count => count + 1);
    this.apply();
  }

  close(): void {
    if (!this.enabled) return;
    this.screens.update(count => Math.max(0, count - 1));
    this.apply();
  }

  setRuler(ruler: ReadingRuler): void {
    this.update({ ruler });
  }

  setUnderlineLinks(underlineLinks: boolean): void {
    this.update({ underlineLinks });
  }

  setReader(change: Partial<ReaderSettings>): void {
    this.update({ reader: { ...this.reader(), ...change } });
  }

  /** Drops the reader's own text settings and follows the accessibility panel again. */
  followPanel(): void {
    this.update({ reader: null });
  }

  private update(change: Partial<ContractReadingSettings>): void {
    this.settings.update(settings => ({ ...settings, ...change }));
    appearanceStorage.write(CONTRACT_READING_STORAGE_KEY, JSON.stringify(this.settings()));
    this.apply();
  }

  private panelDefaults(): ReaderSettings {
    const panel = this.display.settings();
    const relaxed = panel.spacing === ReadingSpacing.Relaxed;
    return {
      ...READER_DEFAULTS,
      font: panel.readableFont ? 'readable' : panel.cairoFont ? 'arabic' : 'document',
      relaxed,
      spacing: relaxed ? 2.2 : READER_DEFAULTS.spacing,
    };
  }

  private apply(): void {
    const data = this.document.documentElement.dataset;
    const open = this.screens() > 0;
    if (open && this.underlineLinks()) data['contractLinks'] = 'on';
    else delete data['contractLinks'];
    this.showRuler(open ? this.ruler() : ReadingRuler.Off);
  }

  private showRuler(ruler: ReadingRuler): void {
    if (ruler === ReadingRuler.Off) {
      this.rulerElement?.remove();
      this.rulerElement = null;
      this.document.removeEventListener('pointermove', this.onPointerMove);
      this.document.removeEventListener('keydown', this.onKey);
      this.document.documentElement.removeEventListener('pointerleave', this.onPointerLeave);
      return;
    }
    if (!this.rulerElement) {
      this.rulerElement = this.document.createElement('div');
      this.rulerElement.setAttribute('aria-hidden', 'true');
      this.document.body.append(this.rulerElement);
      this.document.addEventListener('pointermove', this.onPointerMove, { passive: true });
      this.document.addEventListener('keydown', this.onKey);
      this.document.documentElement.addEventListener('pointerleave', this.onPointerLeave);
    }
    const shown = this.rulerElement.classList.contains('is-shown');
    this.rulerElement.className = `${RULER_CLASS} ${RULER_CLASS}--${ruler}`;
    this.rulerElement.classList.toggle('is-shown', shown);
  }

  /** Hidden over menus and dialogs, so it never shades the controls being used. */
  private moveRuler(event: PointerEvent): void {
    const ruler = this.rulerElement;
    if (!ruler) return;
    const overControls = (event.target as Element | null)?.closest?.('.cdk-overlay-container, [aria-modal=true]');
    ruler.style.setProperty('--reading-ruler-y', `${event.clientY}px`);
    ruler.classList.toggle('is-shown', !overControls);
  }

  private read(): ContractReadingSettings {
    try {
      const saved = JSON.parse(appearanceStorage.read(CONTRACT_READING_STORAGE_KEY) ?? '{}');
      return {
        ruler: parseEnum(ReadingRuler, saved?.ruler, ReadingRuler.Off),
        underlineLinks: saved?.underlineLinks === true,
        reader: saved?.reader ? readerSettingsFrom(saved.reader) : null,
      };
    } catch {
      return { ruler: ReadingRuler.Off, underlineLinks: false, reader: null };
    }
  }
}
