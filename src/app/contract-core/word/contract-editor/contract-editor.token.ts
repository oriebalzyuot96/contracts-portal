import { InjectionToken } from '@angular/core';
import type { ContractEditorComponent } from './contract-editor.component';

/** The ContractEditorComponent whose template regions its child components render. */
export const CONTRACT_EDITOR = new InjectionToken<ContractEditorComponent>('CONTRACT_EDITOR');
