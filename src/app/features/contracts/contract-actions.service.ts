import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ContractStatus, RecipientRole, RecipientState } from '../../core/data/data.enums';
import { Contract } from '../../core/data/data.types';
import { PortalStore } from '../../core/data/portal-store.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConfirmService } from '../../shared/ui/confirm/confirm.service';
import { MenuItem } from '../../shared/ui/menu/menu.types';
import { ToastService } from '../../shared/ui/toast/toast.service';
import { ContractAction } from './contract-action.enum';

const DAY = 86_400_000;

/** One place for what can be done to a contract, so the list, the card and the details page agree. */
@Injectable({ providedIn: 'root' })
export class ContractActionsService {
  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  readonly sendCopyFor = signal<Contract | null>(null);

  awaitingMe(c: Contract): boolean {
    return this.store.isAwaiting(c, this.store.currentUser());
  }

  currentIsApprover(c: Contract): boolean {
    return c.recipients.find(r => r.state === RecipientState.Current)?.role === RecipientRole.Approver;
  }

  daysToExpiry(c: Contract): number {
    return Math.ceil((new Date(`${c.expiryDate}T23:59:59`).getTime() - Date.now()) / DAY);
  }

  expiringSoon(c: Contract): boolean {
    const d = this.daysToExpiry(c);
    return c.status === ContractStatus.Active && d >= 0 && d <= 30;
  }

  progress(c: Contract): { done: number; total: number } {
    const actors = c.recipients.filter(r => r.role !== RecipientRole.Copy);
    return { done: actors.filter(r => r.state === RecipientState.Done).length, total: actors.length };
  }

  /** The single most useful next step, shown as a button beside the menu. */
  primary(c: Contract): ContractAction | null {
    if (this.awaitingMe(c)) return ContractAction.Approve;
    if (c.status === ContractStatus.Draft) return ContractAction.Edit;
    if (c.status === ContractStatus.Rejected) return ContractAction.Resubmit;
    if (c.status === ContractStatus.NoResponse) return ContractAction.Remind;
    return null;
  }

  available(c: Contract): ContractAction[] {
    const list: ContractAction[] = [ContractAction.View];
    const open = this.store.isOpen(c);
    if (this.awaitingMe(c)) list.push(ContractAction.Approve, ContractAction.Reject);
    if (c.status === ContractStatus.Draft) list.push(ContractAction.Edit);
    if (c.status === ContractStatus.Rejected) list.push(ContractAction.Resubmit);
    if (open) list.push(ContractAction.Remind, ContractAction.ResendLink, ContractAction.CopyLink);
    if (c.status === ContractStatus.Active || c.status === ContractStatus.Closed) list.push(ContractAction.SendCopy);
    list.push(ContractAction.Duplicate);
    if (c.status === ContractStatus.Active) list.push(ContractAction.Close);
    if (open) list.push(ContractAction.Cancel);
    if (c.status === ContractStatus.Draft) list.push(ContractAction.Delete);
    return list;
  }

  menu(c: Contract, skip: readonly ContractAction[] = []): MenuItem<ContractAction>[] {
    const danger = new Set([ContractAction.Cancel, ContractAction.Delete, ContractAction.Reject]);
    let separated = false;
    return this.available(c)
      .filter(a => !skip.includes(a))
      .map(a => {
        const item: MenuItem<ContractAction> = {
          id: a,
          label: this.label(c, a),
          icon: this.icon(a),
          danger: danger.has(a),
        };
        if (danger.has(a) && !separated) {
          item.separatorBefore = true;
          separated = true;
        }
        return item;
      });
  }

  label(c: Contract, a: ContractAction): string {
    if (a === ContractAction.Approve) return this.i18n.t(this.currentIsApprover(c) ? 'action.approve' : 'action.sign');
    return this.i18n.t(`action.${a}`);
  }

  icon(a: ContractAction): MenuItem['icon'] {
    const map: Record<ContractAction, MenuItem['icon']> = {
      [ContractAction.View]: 'eye',
      [ContractAction.Edit]: 'edit',
      [ContractAction.Approve]: 'sign',
      [ContractAction.Reject]: 'ban',
      [ContractAction.Remind]: 'bell',
      [ContractAction.ResendLink]: 'send',
      [ContractAction.CopyLink]: 'link',
      [ContractAction.SendCopy]: 'mail',
      [ContractAction.Duplicate]: 'copy',
      [ContractAction.Resubmit]: 'refresh',
      [ContractAction.Close]: 'lock',
      [ContractAction.Cancel]: 'x',
      [ContractAction.Delete]: 'trash',
    };
    return map[a];
  }

  async run(c: Contract, action: ContractAction): Promise<void> {
    const t = this.i18n.t.bind(this.i18n);
    switch (action) {
      case ContractAction.View:
        await this.router.navigate(['/contracts', c.id]);
        return;
      case ContractAction.Edit:
      case ContractAction.Resubmit:
        await this.router.navigate(['/contracts', c.id, 'edit']);
        return;
      case ContractAction.Approve: {
        const approver = this.currentIsApprover(c);
        const answer = await this.confirm.ask({
          heading: t(approver ? 'confirm.approveTitle' : 'confirm.signTitle'),
          text: t(approver ? 'confirm.approveText' : 'confirm.signText', { name: c.fileName }),
          confirmLabel: t(approver ? 'action.approve' : 'action.sign'),
        });
        if (!answer.confirmed) return;
        this.store.act(c.id, true);
        this.toast.success(t(approver ? 'toast.approved' : 'toast.signed', { name: c.fileName }));
        return;
      }
      case ContractAction.Reject: {
        const answer = await this.confirm.ask({
          heading: t('confirm.rejectTitle'),
          text: t('confirm.rejectText', { name: c.fileName }),
          confirmLabel: t('action.reject'),
          danger: true,
          reasonLabel: t('confirm.rejectReason'),
        });
        if (!answer.confirmed) return;
        this.store.act(c.id, false, answer.reason);
        this.toast.info(t('toast.rejected', { name: c.fileName }));
        return;
      }
      case ContractAction.Remind:
        this.store.remind(c.id);
        this.toast.success(t('toast.reminded', { name: this.currentName(c) }));
        return;
      case ContractAction.ResendLink:
        this.store.resendLink(c.id);
        this.toast.success(t('toast.linkResent', { name: this.currentName(c) }));
        return;
      case ContractAction.CopyLink: {
        const url = `${this.document.baseURI}sign/${c.reference}`;
        try {
          await this.document.defaultView?.navigator.clipboard.writeText(url);
          this.toast.success(t('toast.linkCopied'));
        } catch {
          this.toast.error(t('toast.linkCopyFailed'));
        }
        return;
      }
      case ContractAction.SendCopy:
        this.sendCopyFor.set(c);
        return;
      case ContractAction.Duplicate: {
        const copy = this.store.duplicate(c.id);
        if (!copy) return;
        this.toast.success(t('toast.duplicated'));
        await this.router.navigate(['/contracts', copy.id, 'edit']);
        return;
      }
      case ContractAction.Close: {
        const answer = await this.confirm.ask({
          heading: t('confirm.closeTitle'),
          text: t('confirm.closeText', { name: c.fileName }),
          confirmLabel: t('action.close'),
        });
        if (!answer.confirmed) return;
        this.store.close(c.id);
        this.toast.success(t('toast.closed'));
        return;
      }
      case ContractAction.Cancel: {
        const answer = await this.confirm.ask({
          heading: t('confirm.cancelTitle'),
          text: t('confirm.cancelText', { name: c.fileName }),
          confirmLabel: t('action.cancel'),
          danger: true,
          reasonLabel: t('confirm.cancelReason'),
        });
        if (!answer.confirmed) return;
        this.store.cancel(c.id, answer.reason);
        this.toast.info(t('toast.cancelled'));
        return;
      }
      case ContractAction.Delete: {
        const answer = await this.confirm.ask({
          heading: t('confirm.deleteTitle'),
          text: t('confirm.deleteText', { name: c.fileName }),
          confirmLabel: t('action.delete'),
          danger: true,
        });
        if (!answer.confirmed) return;
        this.store.deleteContract(c.id);
        this.toast.info(t('toast.deleted'));
        if (this.router.url.startsWith(`/contracts/${c.id}`)) await this.router.navigate(['/contracts']);
        return;
      }
    }
  }

  sendCopy(c: Contract, emails: readonly string[]): void {
    this.store.sendCopy(c.id, emails);
    this.toast.success(this.i18n.t('toast.copySent', { count: emails.length }));
    this.sendCopyFor.set(null);
  }

  private currentName(c: Contract): string {
    return c.recipients.find(r => r.state === RecipientState.Current)?.name ?? '';
  }
}
