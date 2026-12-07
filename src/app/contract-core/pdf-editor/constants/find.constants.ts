import type { PdfFindStatus } from '../models/find-pdf-find-status.model';
import { PdfFindState } from '../enums/find-pdf-find-state.enum';

export const EMPTY_FIND: PdfFindStatus = { query: '', current: 0, total: 0, state: PdfFindState.Idle };
