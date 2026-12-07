import { Injectable, signal } from '@angular/core';
import type { FieldPanelHandler } from '../../models/field-panel-bridge-field-panel-handler.model';
@Injectable({ providedIn: 'root' })
export class PdfFieldPanelBridge {
  private readonly current = signal<FieldPanelHandler | null>(null);
  readonly handler = this.current.asReadonly();

  attach(handler: FieldPanelHandler): void {
    this.current.set(handler);
  }

  detach(handler: FieldPanelHandler): void {
    if (this.current() === handler) this.current.set(null);
  }
}
