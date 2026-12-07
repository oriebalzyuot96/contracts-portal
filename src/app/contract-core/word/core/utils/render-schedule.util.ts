import { afterNextRender, Injector } from '@angular/core';

/** Runs `fn` once Angular has rendered the next change, for work that needs the new DOM. */
export function scheduleAfterRender(injector: Injector, fn: () => void): void {
  afterNextRender({ write: fn }, { injector });
}
