import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Subscription, timer } from 'rxjs';
import { Tone } from '../../../core/data/data.enums';

export interface Toast {
  id: number;
  tone: Tone;
  text: string;
}

const LIFETIME_MS = 4500;

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<readonly Toast[]>([]);
  private readonly timers = new Map<number, Subscription>();
  private seq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timers.forEach(t => t.unsubscribe()));
  }

  success(text: string): void {
    this.show(Tone.Success, text);
  }

  info(text: string): void {
    this.show(Tone.Info, text);
  }

  error(text: string): void {
    this.show(Tone.Danger, text);
  }

  dismiss(id: number): void {
    this.timers.get(id)?.unsubscribe();
    this.timers.delete(id);
    this.toasts.update(list => list.filter(t => t.id !== id));
  }

  private show(tone: Tone, text: string): void {
    const id = ++this.seq;
    this.toasts.update(list => [...list.slice(-2), { id, tone, text }]);
    this.timers.set(id, timer(LIFETIME_MS).subscribe(() => this.dismiss(id)));
  }
}
