import type { FieldStep } from './pdf-field-store.types';
import type { MembershipStep } from '../models/field-store-membership-step.model';

export type HistoryStep = FieldStep | MembershipStep;
