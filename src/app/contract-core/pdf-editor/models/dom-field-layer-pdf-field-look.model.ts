import { PdfFieldLayerMode } from '../enums/dom-field-layer-pdf-field-layer-mode.enum';

/** How one field is drawn and which chrome it shows, decided per render pass. */
export interface PdfFieldLook {
  mode: PdfFieldLayerMode;
  interactive: boolean;
  /** Edit mode: a locked field. It takes a right-click (its menu has Unlock) but cannot be dragged. */
  locked?: boolean;
  /** Edit mode: the active field, which shows the controls. */
  selected: boolean;
  /** Approval: the focused field, with recipient colours and the gear. */
  focused: boolean;
  /** Approval: required field still empty — stronger outline so signers notice. */
  markRequired?: boolean;
  /** “Show my fields” (approval) or “Highlight all fields” (editing) is on: outline only, not full focus chrome. */
  outlinePulse?: boolean;
  /** "Highlight empty fields" is on and this field has no value yet (while editing: a required one). */
  emptyMark?: boolean;
  /** Approval: the focused field's place among the signer's own fields, in the order Next visits them. */
  position?: { index: number; total: number } | null;
  highlightColor?: string;
  showGear: boolean;
  /** `move` is read in approval only: the signer may drag the field, so it takes a move cursor. */
  controls: {
    resize: boolean;
    delete: boolean;
    settings: boolean;
    rotate?: boolean;
    move?: boolean;
  };
  /** Edit mode: the recipient who fills the field in, shown on hover and while selected. */
  owner?: { name: string; color: string } | null;
  /** Edit mode: round handles on every side and corner instead of the corner grip. */
  handles?: 'corner' | 'circles';
  /** Approval: resizing keeps the proportions, so only the corner handles show. */
  cornersOnly?: boolean;
  /** Approval: the signer moved or resized this field, so it can be put back. */
  arranged?: boolean;
}
