import type { SignatureProblemCode } from '../enums/signatures-signature-problem-code.enum';
import type { SignatureWarningCode } from '../enums/signatures-signature-warning-code.enum';
import type { SignatureIssue } from '../types/signatures-verify.types';

/** Collects the problems and warnings found while checking one signature. */
export class ReportBuilder {
  readonly problems: SignatureIssue<SignatureProblemCode>[] = [];
  readonly warnings: SignatureIssue<SignatureWarningCode>[] = [];
  problem(code: SignatureProblemCode, message: string): void {
    this.problems.push({ code, message });
  }
  warn(code: SignatureWarningCode, message: string): void {
    if (!this.warnings.some(w => w.code === code && w.message === message))
      this.warnings.push({ code, message });
  }
}
