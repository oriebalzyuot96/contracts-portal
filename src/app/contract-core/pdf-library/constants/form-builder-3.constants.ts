/** Ceilings on what the builder accepts: field specs come from documents and users, not from us. */
export const FORM_BUILDER_LIMITS = {
  /** Fields in one call. */
  maxFields: 2000,
  /** Options of one radio group, dropdown or list. */
  maxOptions: 500,
  /** Characters of a partial field name; longer names are cut. */
  maxNameLength: 128,
  /** Characters of a value, an option value or an option label. */
  maxValueLength: 32_768,
  /** Characters of a tooltip. */
  maxTooltipLength: 1024,
  /** Largest /MaxLen. */
  maxMaxLength: 10_000,
  /** Smallest widget side in points. */
  minSize: 1,
  /** Points a widget may stick out of the displayed page. */
  boundsTolerance: 2,
  /** Suffixes tried to make a name unique. */
  maxNameSuffix: 100_000,
  /** Existing root fields read when collecting names. */
  maxExistingFields: 100_000,
} as const;
