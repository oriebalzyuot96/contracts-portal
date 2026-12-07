import { InjectionToken } from '@angular/core';
import type { FieldInspector } from './field-inspector.component';

/** The FieldInspector whose template regions its child components render. */
export const FIELD_INSPECTOR = new InjectionToken<FieldInspector>('FIELD_INSPECTOR');
