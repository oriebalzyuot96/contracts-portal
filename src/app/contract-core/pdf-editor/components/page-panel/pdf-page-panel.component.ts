import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { templateThumbnail } from '../../pdf-signature-templates';
import { SECTOR_ORDER, SECTORS, SIGNATURE_TEMPLATES } from '../../constants/signature-templates.constants';
import { type SignatureSector } from '../../types/signature-templates-signature-sector.types';
import { type SignatureTemplate } from '../../models/signature-templates-signature-template.model';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfTextService } from '../../services/text/pdf-text.service';
import type { SignatureLayout } from '../../types/page-ops-signature-layout.types';
import { SIGNATURE_LAYOUTS } from '../../constants/signature-page.constants';

const LAYOUT_LABEL: Record<SignatureLayout, string> = {
  cards: 'PDF_EDITOR_SIGN_PAGE_CARDS',
  table: 'PDF_EDITOR_SIGN_PAGE_TABLE',
  lines: 'PDF_EDITOR_SIGN_PAGE_LINES',
  blank: 'PDF_EDITOR_SIGN_PAGE_BLANK',
};

/** Asks before a page is deleted or flattened, and offers the signatures page samples. */
@Component({
  selector: 'dc-pdf-page-panel',
  imports: [A11yModule, TranslateModule, MatIconModule, NgTemplateOutlet],
  templateUrl: './pdf-page-panel.component.html',
  styleUrl: './pdf-page-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfPagePanelComponent {
  private readonly context = inject(PdfEditorContext);
  private readonly text = inject(PdfTextService, { optional: true });
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly state = this.context.pagePanel;
  protected readonly layouts = SIGNATURE_LAYOUTS;
  protected readonly labels = LAYOUT_LABEL;
  protected readonly picked = linkedSignal<string>(() => (this.state(), 'general.band'));
  private readonly translate = inject(TranslateService);
  protected readonly templates = SIGNATURE_TEMPLATES;
  protected readonly sectors = SECTOR_ORDER;
  protected readonly sectorInfo = SECTORS;
  protected readonly sector = signal<SignatureSector | 'all' | 'basic'>('all');
  protected readonly query = signal('');
  /** The designs of the chosen sector that match the search, in sector then style order. */
  protected readonly shown = computed(() => {
    const sector = this.sector();
    const words = this.query().trim().toLowerCase();
    return SIGNATURE_TEMPLATES.filter(
      t =>
        (sector === 'all' || t.sector === sector) && (!words || this.searchText(t).includes(words))
    );
  });
  /** Pictures of the designs, drawn a few at a time so the dialog opens at once. */
  protected readonly thumbs = signal<Record<string, string>>({});
  protected readonly addFields = linkedSignal(() => (this.state(), true));

  constructor() {
    let timer: ReturnType<typeof setTimeout> | null = null;
    effect(() => {
      const open = this.state()?.mode === 'signatures';
      const shown = this.shown();
      if (!open) return;
      untracked(() => {
        if (timer) clearTimeout(timer);
        const missing = shown.filter(t => !this.thumbs()[t.id]);
        const draw = (): void => {
          const batch = missing.splice(0, 6);
          if (!batch.length) return;
          const lang =
            this.translate.currentLang === 'ar' || document.documentElement.lang === 'ar'
              ? 'ar'
              : 'en';
          const names =
            lang === 'ar'
              ? ['محمد العتيبي', 'نورة القحطاني', 'خالد الشهري']
              : ['Mohammed Ali', 'Noura Saad', 'Khalid Omar'];
          const t = (key: string) => this.translate.instant(key);
          const text = {
            signature: t('SIGNATURE'),
            date: t('SIGN_DATE'),
            name: t('PDF_EDITOR_SIGN_PAGE_NAME'),
            role: t('PDF_EDITOR_SIGN_ROLE'),
            witness: t('PDF_EDITOR_SIGN_WITNESS'),
            seal: t('PDF_EDITOR_SIGN_SEAL'),
            reference: t('PDF_EDITOR_SIGN_REFERENCE'),
          };
          const next = { ...this.thumbs() };
          for (const template of batch) {
            try {
              next[template.id] = templateThumbnail(template, lang, text, names);
            } catch {
              // A design that cannot be drawn keeps its placeholder.
            }
          }
          this.thumbs.set(next);
          timer = setTimeout(draw, 16);
        };
        draw();
      });
    });
    inject(DestroyRef).onDestroy(() => timer && clearTimeout(timer));
    afterRenderEffect(() => {
      const s = this.state();
      if (!s) return;
      // Deleting and flattening start on Cancel, so Enter never changes the page by accident.
      const first =
        s.mode === 'signatures' ? 'input:checked' : `[data-testid=pdf-page-${s.mode}-cancel]`;
      this.panel()?.nativeElement.querySelector<HTMLElement>(first)?.focus();
    });
  }

  protected confirm(): void {
    const s = this.state();
    if (!s) return;
    // Read before closing: closing resets the choices.
    const layout = this.picked();
    const addFields = this.addFields() && layout !== 'blank';
    this.close();
    if (s.mode === 'delete') this.context.editPages({ kind: 'delete', page: s.page }, true);
    else if (s.mode === 'flatten') {
      void this.text
        ?.flattenPages([s.page])
        .then(done => done && this.context.notify('PDF_EDITOR_FLATTEN_DONE'));
    } else this.context.editPages({ kind: 'signatures', layout, addFields, at: s.at }, true);
  }

  private searchText(t: SignatureTemplate): string {
    const sector = SECTORS[t.sector];
    return [
      this.translate.instant('PDF_EDITOR_SIGN_SECTOR_' + t.sector),
      this.translate.instant('PDF_EDITOR_SIGN_STYLE_' + t.style),
      sector.title.ar,
      sector.title.en,
      t.sector,
      t.style,
    ]
      .join(' ')
      .toLowerCase();
  }

  protected close(): void {
    this.context.pagePanel.set(null);
  }
}
