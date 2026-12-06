import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ContractStatus,
  ContractType,
  DocumentKind,
  HistoryAction,
  Tone,
  RecipientRole,
  RecipientState,
  ReminderMethod,
} from '../../../core/data/data.enums';
import { ContractDocument, HistoryEntry, Recipient } from '../../../core/data/data.types';
import { contractTone, initials, recipientTone } from '../../../core/data/labels';
import { PortalStore } from '../../../core/data/portal-store.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Language } from '../../../core/i18n/i18n.enums';
import { AppDatePipe, MoneyPipe, RelativeTimePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { EmptyStateComponent } from '../../../shared/ui/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { IconName } from '../../../shared/ui/icon/icon.types';
import { MenuComponent } from '../../../shared/ui/menu/menu.component';
import { PillComponent } from '../../../shared/ui/pill/pill.component';
import { SegmentedComponent } from '../../../shared/ui/segmented/segmented.component';
import { SelectOption } from '../../../shared/ui/select/select.types';
import { TabsComponent } from '../../../shared/ui/tabs/tabs.component';
import { TabItem } from '../../../shared/ui/tabs/tabs.types';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { ContractAction } from '../contract-action.enum';
import { ContractActionsService } from '../contract-actions.service';
import { DocumentPreviewComponent } from '../document-preview/document-preview.component';
import { SendCopyDialogComponent } from '../send-copy/send-copy-dialog.component';
import { ActivityFilter, DetailsTab } from './details.enums';

const SIGNATURE_ACTIONS: readonly HistoryAction[] = [HistoryAction.Signed, HistoryAction.Approved, HistoryAction.Rejected, HistoryAction.Viewed];
const REMINDER_ACTIONS: readonly HistoryAction[] = [HistoryAction.Reminded, HistoryAction.LinkResent, HistoryAction.CopySent];

@Component({
  selector: 'app-contract-details',
  imports: [
    RouterLink,
    TabsComponent,
    SegmentedComponent,
    PillComponent,
    MenuComponent,
    IconComponent,
    EmptyStateComponent,
    DocumentPreviewComponent,
    SendCopyDialogComponent,
    TranslatePipe,
    AppDatePipe,
    RelativeTimePipe,
    MoneyPipe,
  ],
  templateUrl: './contract-details.component.html',
  styleUrls: ['./contract-details.component.scss', './contract-details-tabs.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractDetailsComponent {
  /** Bound from the route parameter. */
  readonly id = input.required<string>();

  protected readonly store = inject(PortalStore);
  protected readonly actions = inject(ContractActionsService);
  protected readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);

  protected readonly Tab = DetailsTab;
  protected readonly Action = ContractAction;
  protected readonly Status = ContractStatus;
  protected readonly Role = RecipientRole;
  protected readonly State = RecipientState;
  protected readonly ToneEnum = Tone;
  protected readonly DocKind = DocumentKind;
  protected readonly initials = initials;
  protected readonly recipientTone = recipientTone;

  protected readonly tab = signal<DetailsTab>(DetailsTab.Overview);
  protected readonly activityFilter = signal<ActivityFilter>(ActivityFilter.All);
  protected readonly previewDoc = signal<ContractDocument | null>(null);

  protected readonly contract = computed(() => this.store.contract(this.id()));
  protected readonly tone = computed(() => contractTone(this.contract()?.status ?? ContractStatus.Draft));
  protected readonly creator = computed(() => this.store.user(this.contract()?.creatorId ?? ''));
  protected readonly department = computed(() => this.store.department(this.contract()?.departmentId ?? ''));
  protected readonly flow = computed(() => this.contract()?.recipients.filter(r => r.role !== RecipientRole.Copy) ?? []);
  protected readonly copies = computed(() => this.contract()?.recipients.filter(r => r.role === RecipientRole.Copy) ?? []);
  protected readonly progress = computed(() => {
    const c = this.contract();
    return c ? this.actions.progress(c) : { done: 0, total: 0 };
  });
  protected readonly primary = computed(() => {
    const c = this.contract();
    return c ? this.actions.primary(c) : null;
  });
  protected readonly menu = computed(() => {
    const c = this.contract();
    if (!c) return [];
    const skip = [ContractAction.View];
    const p = this.primary();
    if (p) skip.push(p);
    return this.actions.menu(c, skip);
  });
  protected readonly daysLeft = computed(() => {
    const c = this.contract();
    return c ? this.actions.daysToExpiry(c) : 0;
  });

  protected readonly tabs = computed<TabItem<DetailsTab>[]>(() => {
    const c = this.contract();
    return [
      { id: DetailsTab.Overview, label: this.i18n.t('details.tabOverview'), icon: 'dash' },
      { id: DetailsTab.Recipients, label: this.i18n.t('details.tabRecipients'), icon: 'users', count: c?.recipients.length },
      { id: DetailsTab.Documents, label: this.i18n.t('details.tabDocuments'), icon: 'clip', count: c?.documents.length },
      { id: DetailsTab.Activity, label: this.i18n.t('details.tabActivity'), icon: 'history', count: c?.history.length },
      { id: DetailsTab.Reminders, label: this.i18n.t('details.tabReminders'), icon: 'bell' },
    ];
  });

  protected readonly activityOptions = computed<SelectOption<ActivityFilter>[]>(() =>
    Object.values(ActivityFilter).map(v => ({ value: v, label: this.i18n.t(`activity.${v}`) })),
  );

  protected readonly activity = computed<HistoryEntry[]>(() => {
    const list = this.contract()?.history ?? [];
    switch (this.activityFilter()) {
      case ActivityFilter.Signatures:
        return list.filter(h => SIGNATURE_ACTIONS.includes(h.action));
      case ActivityFilter.Reminders:
        return list.filter(h => REMINDER_ACTIONS.includes(h.action));
      case ActivityFilter.Changes:
        return list.filter(h => !SIGNATURE_ACTIONS.includes(h.action) && !REMINDER_ACTIONS.includes(h.action));
      default:
        return list;
    }
  });

  protected statusLabel(status: ContractStatus): string {
    return this.i18n.t(`status.${status}`);
  }

  protected typeLabel(type: ContractType): string {
    return this.i18n.t(`type.${type}`);
  }

  protected roleLabel(r: Recipient): string {
    return this.i18n.t(`role.${r.role}`);
  }

  protected stateLabel(r: Recipient): string {
    if (r.state === RecipientState.Done) return this.i18n.t(r.role === RecipientRole.Approver ? 'state.approved' : r.role === RecipientRole.Copy ? 'state.copySent' : 'state.signed');
    return this.i18n.t(`state.${r.state}`);
  }

  protected kindLabel(r: Recipient): string {
    return this.i18n.t(`kind.${r.kind}`);
  }

  protected historyLabel(h: HistoryEntry): string {
    return this.i18n.t(`history.${h.action}`);
  }

  protected historyIcon(h: HistoryEntry): IconName {
    const map: Partial<Record<HistoryAction, IconName>> = {
      [HistoryAction.Created]: 'plus',
      [HistoryAction.Edited]: 'edit',
      [HistoryAction.Sent]: 'send',
      [HistoryAction.Viewed]: 'eye',
      [HistoryAction.Approved]: 'check',
      [HistoryAction.Signed]: 'sign',
      [HistoryAction.Rejected]: 'ban',
      [HistoryAction.Cancelled]: 'x',
      [HistoryAction.Reminded]: 'bell',
      [HistoryAction.CopySent]: 'mail',
      [HistoryAction.LinkResent]: 'link',
      [HistoryAction.Closed]: 'lock',
      [HistoryAction.Resubmitted]: 'refresh',
    };
    return map[h.action] ?? 'info';
  }

  protected historyTone(h: HistoryEntry): string {
    if (h.action === HistoryAction.Signed || h.action === HistoryAction.Approved) return 'success';
    if (h.action === HistoryAction.Rejected || h.action === HistoryAction.Cancelled) return 'danger';
    if (h.action === HistoryAction.Reminded) return 'caution';
    return 'brand';
  }

  protected methodLabel(method: ReminderMethod): string {
    return this.i18n.t(`method.${method}`);
  }

  protected signLabel(): string {
    const c = this.contract();
    return c ? this.i18n.t(`sign.${c.signMethod}`) : '';
  }

  protected orderLabel(): string {
    const c = this.contract();
    return c ? this.i18n.t(`order.${c.signingOrder}`) : '';
  }

  protected categoryLabel(): string {
    const c = this.contract();
    return c ? this.i18n.t(`category.${c.category}`) : '';
  }

  protected roleName(roleId: string | undefined): string {
    const role = this.store.role(roleId ?? '');
    if (!role) return '';
    return this.i18n.lang() === Language.Ar ? role.nameAr : role.name;
  }

  protected async copyReference(): Promise<void> {
    const ref = this.contract()?.reference ?? '';
    try {
      await navigator.clipboard.writeText(ref);
      this.toast.success(this.i18n.t('toast.referenceCopied'));
    } catch {
      this.toast.error(this.i18n.t('toast.linkCopyFailed'));
    }
  }

  protected run(action: ContractAction): void {
    const c = this.contract();
    if (c) void this.actions.run(c, action);
  }

  protected formatSize(kb: number): string {
    return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
  }
}
