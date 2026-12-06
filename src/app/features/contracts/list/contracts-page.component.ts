import { ChangeDetectionStrategy, Component, computed, DOCUMENT, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ContractStatus, ContractType, RecipientRole, Tone } from '../../../core/data/data.enums';
import { Contract } from '../../../core/data/data.types';
import { contractTone, initials } from '../../../core/data/labels';
import { PortalStore } from '../../../core/data/portal-store.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { AppDatePipe, RelativeTimePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { CheckboxComponent } from '../../../shared/ui/checkbox/checkbox.component';
import { ConfirmService } from '../../../shared/ui/confirm/confirm.service';
import { EmptyStateComponent } from '../../../shared/ui/empty-state/empty-state.component';
import { FilterMenuComponent } from '../../../shared/ui/filter-menu/filter-menu.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { MenuComponent } from '../../../shared/ui/menu/menu.component';
import { PagerComponent } from '../../../shared/ui/pager/pager.component';
import { PillComponent } from '../../../shared/ui/pill/pill.component';
import { SelectComponent } from '../../../shared/ui/select/select.component';
import { SelectOption } from '../../../shared/ui/select/select.types';
import { TabsComponent } from '../../../shared/ui/tabs/tabs.component';
import { TabItem } from '../../../shared/ui/tabs/tabs.types';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { ContractAction, ContractSort, ContractsTab, CreatedRange, QuickFilter } from '../contract-action.enum';
import { ContractActionsService } from '../contract-actions.service';
import { SendCopyDialogComponent } from '../send-copy/send-copy-dialog.component';
import { buildCsv } from './contracts-csv';

const DAY = 86_400_000;

@Component({
  selector: 'app-contracts-page',
  imports: [
    RouterLink,
    TabsComponent,
    FilterMenuComponent,
    SelectComponent,
    CheckboxComponent,
    MenuComponent,
    PillComponent,
    PagerComponent,
    EmptyStateComponent,
    IconComponent,
    SendCopyDialogComponent,
    TranslatePipe,
    AppDatePipe,
    RelativeTimePipe,
  ],
  templateUrl: './contracts-page.component.html',
  styleUrls: ['./contracts-page.component.scss', './contracts-table.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractsPageComponent {
  protected readonly store = inject(PortalStore);
  protected readonly actions = inject(ContractActionsService);
  protected readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  protected readonly tab = signal<ContractsTab>(ContractsTab.All);
  protected readonly quick = signal<QuickFilter>(QuickFilter.None);
  protected readonly query = signal('');
  protected readonly statuses = signal<readonly ContractStatus[]>([]);
  protected readonly types = signal<readonly ContractType[]>([]);
  protected readonly departments = signal<readonly string[]>([]);
  protected readonly range = signal<CreatedRange | null>(CreatedRange.Any);
  protected readonly sort = signal<ContractSort | null>(ContractSort.Newest);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());

  protected readonly Tab = ContractsTab;
  protected readonly Quick = QuickFilter;
  protected readonly Action = ContractAction;
  protected readonly tone = contractTone;
  protected readonly initials = initials;

  private readonly mine = computed(() => this.store.awaitingMe());
  private readonly drafts = computed(() => this.store.contracts().filter(c => c.status === ContractStatus.Draft));

  protected readonly tabs = computed<TabItem<ContractsTab>[]>(() => [
    { id: ContractsTab.All, label: this.i18n.t('contracts.tabAll'), icon: 'contract' },
    { id: ContractsTab.Drafts, label: this.i18n.t('contracts.tabDrafts'), icon: 'draft', count: this.drafts().length },
    { id: ContractsTab.Mine, label: this.i18n.t('contracts.tabMine'), icon: 'review', count: this.mine().length },
  ]);

  protected readonly kpis = computed(() => {
    const all = this.store.contracts();
    return [
      { id: QuickFilter.Mine, icon: 'review' as const, label: 'kpi.mine' as const, value: this.mine().length, tone: Tone.Brand },
      { id: QuickFilter.InProgress, icon: 'clock' as const, label: 'kpi.inProgress' as const, value: all.filter(c => this.store.isOpen(c)).length, tone: Tone.Caution },
      { id: QuickFilter.ExpiringSoon, icon: 'alert' as const, label: 'kpi.expiring' as const, value: all.filter(c => this.actions.expiringSoon(c)).length, tone: Tone.Warning },
      { id: QuickFilter.Completed, icon: 'check' as const, label: 'kpi.completed' as const, value: all.filter(c => c.status === ContractStatus.Active || c.status === ContractStatus.Closed).length, tone: Tone.Success },
    ];
  });

  protected readonly statusOptions = computed<SelectOption<ContractStatus>[]>(() =>
    Object.values(ContractStatus).map(s => ({
      value: s,
      label: this.i18n.t(`status.${s}`),
      hint: String(this.store.contracts().filter(c => c.status === s).length),
    })),
  );
  protected readonly typeOptions = computed<SelectOption<ContractType>[]>(() =>
    Object.values(ContractType).map(v => ({ value: v, label: this.i18n.t(`type.${v}`) })),
  );
  protected readonly departmentOptions = computed<SelectOption<string>[]>(() =>
    this.store.departments().map(d => ({ value: d.id, label: d.name })),
  );
  protected readonly rangeOptions = computed<SelectOption<CreatedRange>[]>(() =>
    Object.values(CreatedRange).map(v => ({ value: v, label: this.i18n.t(`range.${v}`) })),
  );
  protected readonly sortOptions = computed<SelectOption<ContractSort>[]>(() =>
    Object.values(ContractSort).map(v => ({ value: v, label: this.i18n.t(`sort.${v}`) })),
  );

  protected readonly activeFilterCount = computed(
    () =>
      this.statuses().length +
      this.types().length +
      this.departments().length +
      (this.range() !== CreatedRange.Any ? 1 : 0) +
      (this.quick() !== QuickFilter.None ? 1 : 0) +
      (this.query() ? 1 : 0),
  );

  protected readonly filtered = computed(() => {
    let list: Contract[];
    if (this.tab() === ContractsTab.Drafts) list = this.drafts();
    else if (this.tab() === ContractsTab.Mine) list = this.mine();
    else list = this.store.contracts();

    switch (this.quick()) {
      case QuickFilter.Mine:
        list = list.filter(c => this.actions.awaitingMe(c));
        break;
      case QuickFilter.InProgress:
        list = list.filter(c => this.store.isOpen(c));
        break;
      case QuickFilter.ExpiringSoon:
        list = list.filter(c => this.actions.expiringSoon(c));
        break;
      case QuickFilter.Completed:
        list = list.filter(c => c.status === ContractStatus.Active || c.status === ContractStatus.Closed);
        break;
    }

    const q = this.query().trim().toLowerCase();
    if (q) {
      list = list.filter(c =>
        [c.fileName, c.reference, ...c.recipients.map(r => r.name)].some(v => v.toLowerCase().includes(q)),
      );
    }
    if (this.statuses().length) list = list.filter(c => this.statuses().includes(c.status));
    if (this.types().length) list = list.filter(c => this.types().includes(c.type));
    if (this.departments().length) list = list.filter(c => this.departments().includes(c.departmentId));
    const range = this.range();
    if (range && range !== CreatedRange.Any) {
      const since = Date.now() - Number(range) * DAY;
      list = list.filter(c => new Date(c.createdAt).getTime() >= since);
    }

    const sorted = [...list];
    switch (this.sort()) {
      case ContractSort.Oldest:
        sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        break;
      case ContractSort.Name:
        sorted.sort((a, b) => a.fileName.localeCompare(b.fileName));
        break;
      case ContractSort.Expiry:
        sorted.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
        break;
      default:
        sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return sorted;
  });

  protected readonly visible = computed(() => {
    const start = (this.page() - 1) * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  protected readonly selectedContracts = computed(() => this.store.contracts().filter(c => this.selected().has(c.id)));
  protected readonly allVisibleSelected = computed(
    () => this.visible().length > 0 && this.visible().every(c => this.selected().has(c.id)),
  );
  protected readonly someVisibleSelected = computed(
    () => !this.allVisibleSelected() && this.visible().some(c => this.selected().has(c.id)),
  );
  protected readonly canBulkRemind = computed(() => this.selectedContracts().some(c => this.store.isOpen(c)));
  protected readonly canBulkDelete = computed(
    () => this.selectedContracts().length > 0 && this.selectedContracts().every(c => c.status === ContractStatus.Draft),
  );

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe(params => {
        const tab = params.get('tab');
        if (tab === ContractsTab.Mine || tab === ContractsTab.Drafts || tab === ContractsTab.All) this.tab.set(tab);
        const q = params.get('q');
        if (q !== null) this.query.set(q);
      });

    effect(() => {
      this.filtered();
      this.page.set(1);
    });
  }

  protected setTab(tab: ContractsTab): void {
    this.tab.set(tab);
    this.selected.set(new Set());
    void this.router.navigate([], { queryParams: { tab: tab === ContractsTab.All ? null : tab }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected toggleQuick(id: QuickFilter): void {
    this.quick.update(q => (q === id ? QuickFilter.None : id));
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected clearFilters(): void {
    this.statuses.set([]);
    this.types.set([]);
    this.departments.set([]);
    this.range.set(CreatedRange.Any);
    this.quick.set(QuickFilter.None);
    this.query.set('');
  }

  protected isSelected(id: string): boolean {
    return this.selected().has(id);
  }

  protected toggleRow(id: string, on: boolean): void {
    this.selected.update(set => {
      const next = new Set(set);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected toggleAllVisible(on: boolean): void {
    this.selected.update(set => {
      const next = new Set(set);
      for (const c of this.visible()) {
        if (on) next.add(c.id);
        else next.delete(c.id);
      }
      return next;
    });
  }

  protected bulkRemind(): void {
    const open = this.selectedContracts().filter(c => this.store.isOpen(c));
    open.forEach(c => this.store.remind(c.id));
    this.toast.success(this.i18n.t('toast.bulkReminded', { count: open.length }));
    this.selected.set(new Set());
  }

  protected async bulkDelete(): Promise<void> {
    const list = this.selectedContracts();
    const answer = await this.confirm.ask({
      heading: this.i18n.t('confirm.bulkDeleteTitle'),
      text: this.i18n.t('confirm.bulkDeleteText', { count: list.length }),
      confirmLabel: this.i18n.t('action.delete'),
      danger: true,
    });
    if (!answer.confirmed) return;
    list.forEach(c => this.store.deleteContract(c.id));
    this.toast.info(this.i18n.t('toast.bulkDeleted', { count: list.length }));
    this.selected.set(new Set());
  }

  protected exportCsv(onlySelected: boolean): void {
    const rows = onlySelected ? this.selectedContracts() : this.filtered();
    const csv = buildCsv(rows, this.i18n, id => this.store.user(id)?.name ?? '');
    const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = this.document.createElement('a');
    a.href = url;
    a.download = `contracts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    this.toast.success(this.i18n.t('toast.exported', { count: rows.length }));
  }

  protected creatorName(c: Contract): string {
    return this.store.user(c.creatorId)?.name ?? '—';
  }

  protected signers(c: Contract): Contract['recipients'] {
    return c.recipients.filter(r => r.role !== RecipientRole.Copy);
  }

  protected progressLabel(c: Contract): string {
    const p = this.actions.progress(c);
    return this.i18n.t('contracts.progress', { done: p.done, total: p.total });
  }

  protected progressPercent(c: Contract): number {
    const p = this.actions.progress(c);
    return p.total ? Math.round((p.done / p.total) * 100) : 0;
  }

  protected expiryNote(c: Contract): string {
    if (c.status !== ContractStatus.Active) return '';
    const d = this.actions.daysToExpiry(c);
    if (d < 0) return '';
    return this.i18n.t('contracts.expiresIn', { days: d });
  }

  protected statusLabel(status: ContractStatus): string {
    return this.i18n.t(`status.${status}`);
  }

  protected typeLabel(type: ContractType): string {
    return this.i18n.t(`type.${type}`);
  }

  protected clearSelection(): void {
    this.selected.set(new Set());
  }
}
