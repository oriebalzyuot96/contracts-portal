import { Injectable, signal } from '@angular/core';

export interface ConfirmRequest {
  heading: string;
  text: string;
  confirmLabel: string;
  danger?: boolean;
  /** When set, the person must type a reason; the promise resolves with it. */
  reasonLabel?: string;
}

export interface ConfirmResult {
  confirmed: boolean;
  reason: string;
}

interface Pending extends ConfirmRequest {
  resolve: (result: ConfirmResult) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly pending = signal<Pending | null>(null);

  ask(request: ConfirmRequest): Promise<ConfirmResult> {
    this.pending()?.resolve({ confirmed: false, reason: '' });
    return new Promise(resolve => this.pending.set({ ...request, resolve }));
  }

  settle(result: ConfirmResult): void {
    this.pending()?.resolve(result);
    this.pending.set(null);
  }
}
