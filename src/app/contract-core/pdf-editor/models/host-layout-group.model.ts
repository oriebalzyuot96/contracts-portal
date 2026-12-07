import type { DetectedField } from './detected-field.model';

export interface HostLayoutGroup {
  readonly recipientKey: string;
  readonly found: DetectedField[];
}
