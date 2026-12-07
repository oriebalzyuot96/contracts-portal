import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Lets the PDF toolbar's menu open the Pages sheet a screen shows. The menu offers the entry only
 * while a sheet is on the page.
 */
@Injectable({ providedIn: 'root' })
export class PagesSheetHostService {
  private readonly sheets = signal(0);
  readonly available = () => this.sheets() > 0;
  readonly openRequests = new Subject<void>();

  register(): () => void {
    this.sheets.update(count => count + 1);
    return () => this.sheets.update(count => Math.max(0, count - 1));
  }

  open(): void {
    this.openRequests.next();
  }
}
