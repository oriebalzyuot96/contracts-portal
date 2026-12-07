import type { ChangeAction } from '../enums/signatures-change-action.enum';
import type { ChangeKind } from '../enums/signatures-change-kind.enum';
import type { DocMdpPermission } from '../enums/signatures-doc-mdp-permission.enum';
import type { FieldLockAction } from '../enums/signatures-field-lock-action.enum';
import type { ModificationStatus } from '../enums/signatures-modification-status.enum';

export interface DocumentChange {
  readonly objectNumber: number;
  readonly action: ChangeAction;
  readonly kind: ChangeKind;
  readonly detail: string;
}

export interface ModificationReport {
  /** `unmodified`: nothing after the signed revision; `allowed`/`disallowed` per `allowedKinds`. */
  readonly status: ModificationStatus;
  /** Index sections appended after the signed revision. */
  readonly revisionsAfter: number;
  /** DocMDP permission level in force; undefined when the document is not certified. */
  readonly docMdpPermission?: DocMdpPermission;
  readonly allowedKinds: readonly ChangeKind[];
  readonly changes: readonly DocumentChange[];
  /** Why the analysis could not finish (status `unknown`). */
  readonly reason?: string;
}

export interface ModificationOptions {
  /** DocMDP permission in force; without one only FieldMDP locks restrict form and annotation changes. */
  readonly permission?: DocMdpPermission;
  /** Overrides the kinds the permission allows. */
  readonly allowedKinds?: readonly ChangeKind[];
}

/** What a form field (or one of its widgets) is, in one revision. */
export interface FieldRole {
  /** Fully qualified field name. */
  readonly name: string;
  readonly signature: boolean;
  /** A signature field whose /V holds a signature dictionary. */
  readonly signed: boolean;
}

/** Fields a signature locks (FieldMDP transform parameters, or the field's /Lock dictionary). */
export interface FieldLock {
  readonly action: FieldLockAction;
  readonly fields: ReadonlySet<string>;
}

/**
 * What each object of one revision is for, by what references it in that revision. Later changes
 * are judged by the role the object had when it was signed, never by what it claims to be after.
 */
export interface RevisionRoles {
  readonly catalog: number;
  readonly info: number;
  /** The catalog's XMP metadata stream. */
  readonly metadata: number;
  /** Every object number referenced, directly or not, from the catalog or the Info dictionary. */
  readonly reachable: ReadonlySet<number>;
  /** Page tree, page content and resources, and every catalog structure other than the form, DSS and XMP. */
  readonly core: ReadonlySet<number>;
  readonly pages: ReadonlySet<number>;
  readonly annotsArrays: ReadonlySet<number>;
  /** Annotations that are not form widgets, and what only they reference. */
  readonly annotations: ReadonlySet<number>;
  readonly acroForm: number;
  readonly fieldsArray: number;
  /** Terminal field dictionaries and their widgets. */
  readonly fields: ReadonlyMap<number, FieldRole>;
  /** Objects referenced from a widget's appearance. */
  readonly fieldAppearance: ReadonlyMap<number, FieldRole>;
  readonly formResources: ReadonlySet<number>;
  readonly dss: ReadonlySet<number>;
  readonly infoReachable: ReadonlySet<number>;
  /** Signature dictionaries that are the /V of a signature field. */
  readonly signatureDicts: ReadonlySet<number>;
  readonly locks: readonly FieldLock[];
}
