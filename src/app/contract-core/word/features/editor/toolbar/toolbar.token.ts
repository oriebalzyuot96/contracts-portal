import { InjectionToken } from '@angular/core';
import type { Toolbar } from './toolbar.component';

/** The Toolbar whose template regions its child components render. */
export const TOOLBAR = new InjectionToken<Toolbar>('TOOLBAR');
