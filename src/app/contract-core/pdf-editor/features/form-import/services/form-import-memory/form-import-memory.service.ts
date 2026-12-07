import { Injectable } from '@angular/core';

/**
 * The documents whose form-field question was answered in this session (added or "not now"), so
 * reopening one, or another editor showing it, does not ask again.
 */
@Injectable({ providedIn: 'root' })
export class FormImportMemoryService {
  private readonly answered = new Set<string>();

  has(key: string): boolean {
    return this.answered.has(key);
  }

  remember(key: string): void {
    this.answered.add(key);
  }
}
