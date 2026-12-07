import { PreviewKind } from '../../../core/enums/preview-kind.enum';

/** What the Contract tools menu shows as on or off. */
export interface ContractMenuState {
  previewing: PreviewKind | null;
  bilingualMode: boolean;
  completion: boolean;
  suggestions: boolean;
}

/** What the View menu's items read from: the choices that change their labels. */
export interface ViewMenuState {
  multiCount: number;
  sideToSide: boolean;
  rulers: boolean;
  grid: boolean;
}
