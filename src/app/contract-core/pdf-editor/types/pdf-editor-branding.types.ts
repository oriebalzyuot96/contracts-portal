/** The signing rules of the contract open in the approval screen. */
export interface PdfEditorApprovalContract {
  readonly contractId: number | null;
  readonly signatureType: number | null;
  readonly isSignatureEditable: boolean;
  readonly isInitialEditable: boolean;
}

export interface PdfEditorBranding {
  /** The colour from the branding settings, or null when none is set. */
  brandColor(): string | null | undefined;
  /** The colour the approval screen currently applies, or null when none is set. */
  appliedBrandColor(): string | null | undefined;
  /** The contract open in the approval screen, or null outside it. */
  approvalContract(): PdfEditorApprovalContract | null;
  /** The approval stepper's current step, or null outside the approval screen. */
  approvalStepId(): number | null;
  /** How many attachments the approval contract carries. */
  approvalAttachmentCount(): number;
  /** Whether a focused field shows its edit button in the approval screen. */
  approvalFieldEdit(): boolean;
}
