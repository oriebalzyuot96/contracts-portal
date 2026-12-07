import { LtvProblemCode } from '../enums/ltv-problem-code.enum';
import { LtvSignatureKind } from '../enums/ltv-signature-kind.enum';
import type { SignatureMaterial, TimestampReport } from '../types/ltv.types';

export interface Draft {
  readonly material: SignatureMaterial;
  kind: LtvSignatureKind;
  vriKey?: string;
  timestamp?: TimestampReport;
  cms: { ocsps: number; crls: number };
  problems: LtvProblemCode[];
}
