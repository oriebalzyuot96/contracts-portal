import type { MembershipStep } from '../models/field-store-membership-step.model';

export type Open =
  | {
      mode: 'record';
      expects: 'added' | 'removed';
      ids: ReadonlySet<string>;
      step: MembershipStep | null;
      until: number;
    }
  | {
      mode: 'replay';
      step: MembershipStep;
      restoring: boolean;
      from: 'past' | 'future';
      moved: boolean;
      at: number;
      until: number;
    };
