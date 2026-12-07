import type { MembershipStep } from '../models/field-store-membership-step.model';

export type HistoryOutcome =
  | { kind: 'clear' }
  | { kind: 'keep' }
  | { kind: 'push'; step: MembershipStep }
  | { kind: 'move'; step: MembershipStep; from: 'past' | 'future' };
