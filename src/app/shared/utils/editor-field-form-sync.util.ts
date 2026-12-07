import { AbstractControl, FormArray, FormControl, FormGroup } from '@angular/forms';

/** What changed on a field inside the PDF editor, by the field's id (a form row's `uuId`). */
export interface EditorFieldChange {
  readonly id: string;
  readonly page?: number;
  readonly position?: { x: number; y: number };
  /** A new box size from a resize, a matched size or the size panel, in PDF points. */
  readonly size?: { width: number; height: number };
  readonly formatting?: Partial<{
    fontFamily: string;
    fontSize: number;
    bold: boolean;
    italic: boolean;
    underline: boolean;
  }>;
  /**
   * The field's own look by property name (the PDF editor's `APPEARANCE_KEYS`); `undefined` puts
   * a part back to the default.
   */
  readonly appearance?: Readonly<Record<string, string | number | undefined>>;
  /** The default value typed in the field's panel. */
  readonly defaultValue?: string;
  /** The field's label typed in its panel. */
  readonly description?: string;
  /** The turn of a stamp or image field, in degrees clockwise. */
  readonly rotation?: number;
  /** The field was locked or unlocked in the editor. */
  readonly locked?: boolean;
}

/**
 * Writes look values into a field's form group, adding the controls the group does not have yet
 * (rows built before the look existed). Returns whether anything changed.
 */
export function writeAppearanceToRow(
  row: FormGroup,
  values: Readonly<Record<string, string | number | boolean | null | undefined>>
): boolean {
  let touched = false;
  for (const [key, raw] of Object.entries(values)) {
    const value = raw ?? null;
    const control = row.get(key);
    if (!control) {
      if (value === null) continue;
      row.addControl(key, new FormControl(value), { emitEvent: false });
      row.get(key)!.markAsDirty();
      touched = true;
      continue;
    }
    if (control.value === value) continue;
    control.setValue(value, { emitEvent: false });
    control.markAsDirty();
    touched = true;
  }
  return touched;
}

const FORMAT_PATHS: Record<string, readonly string[]> = {
  fontFamily: ['formatting.fontFamily', 'formatting.label.fontFamily'],
  fontSize: ['formatting.fontSize', 'formatting.label.fontSize'],
  bold: ['formatting.bold', 'formatting.label.bold'],
  italic: ['formatting.italic', 'formatting.label.italic'],
  underline: ['formatting.underline', 'formatting.label.underline'],
};

function setIfPresent(row: FormGroup, path: string, value: unknown): boolean {
  const control = row.get(path);
  if (!control || control.value === value) return false;
  control.setValue(value, { emitEvent: false });
  control.markAsDirty();
  return true;
}

function collectRows(control: AbstractControl | null | undefined, ids: Set<string>, out: Map<string, Set<FormGroup>>): void {
  if (!control) return;
  if (control instanceof FormGroup) {
    const uuId = control.get('uuId')?.value;
    if (uuId != null && ids.has(String(uuId))) {
      const key = String(uuId);
      if (!out.has(key)) out.set(key, new Set());
      out.get(key)!.add(control);
    }
    for (const child of Object.values(control.controls)) collectRows(child, ids, out);
  } else if (control instanceof FormArray) {
    for (const child of control.controls) collectRows(child, ids, out);
  }
}

/**
 * Writes changes made in the PDF editor (a field moved to another page, a new size or text style) into
 * every form group that holds that field (`uuId`), so the screen's panels and the request sent to
 * the backend carry them. A field moved to another page is a single-page placement: its page list
 * becomes that page. Values are set without firing the screen's own change handlers. Returns how
 * many groups changed.
 */
export function applyEditorFieldChanges(
  roots: readonly (AbstractControl | null | undefined)[],
  changes: readonly EditorFieldChange[]
): number {
  const ids = new Set(changes.map(change => String(change.id)));
  const rows = new Map<string, Set<FormGroup>>();
  for (const root of roots) collectRows(root, ids, rows);

  let changed = 0;
  for (const change of changes) {
    for (const row of rows.get(String(change.id)) ?? []) {
      let touched = false;
      if (change.page !== undefined) {
        touched = setIfPresent(row, 'page', change.page) || touched;
        const pages = row.get('multiLocationIds');
        if (pages && JSON.stringify(pages.value) !== JSON.stringify([change.page])) {
          pages.setValue([change.page], { emitEvent: false });
          pages.markAsDirty();
          touched = true;
        }
        touched = setIfPresent(row, 'customPageRange', String(change.page + 1)) || touched;
      }
      if (change.position) {
        touched = setIfPresent(row, 'position.x', change.position.x) || touched;
        touched = setIfPresent(row, 'position.y', change.position.y) || touched;
      }
      if (change.size) {
        touched = setIfPresent(row, 'size.width', change.size.width) || touched;
        touched = setIfPresent(row, 'size.height', change.size.height) || touched;
      }
      for (const [key, value] of Object.entries(change.formatting ?? {})) {
        if (value === undefined) continue;
        for (const path of FORMAT_PATHS[key] ?? []) touched = setIfPresent(row, path, value) || touched;
      }
      if (change.defaultValue !== undefined) {
        touched = setIfPresent(row, 'defaultValue', change.defaultValue) || touched;
      }
      if (change.description !== undefined) {
        touched = setIfPresent(row, 'description', change.description) || touched;
      }
      if (change.rotation !== undefined) {
        touched = setIfPresent(row, 'rotation', change.rotation) || touched;
      }
      if (change.locked !== undefined) {
        touched = writeAppearanceToRow(row, { isLocked: change.locked }) || touched;
      }
      if (change.appearance) touched = writeAppearanceToRow(row, change.appearance) || touched;
      if (touched) changed++;
    }
  }
  return changed;
}

export type RowTextStyle = Partial<{ bold: boolean; italic: boolean; underline: boolean }>;

export function writeTextStyleToRow(row: FormGroup, style: RowTextStyle): boolean {
  let touched = false;
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined) continue;
    for (const path of FORMAT_PATHS[key] ?? []) touched = setIfPresent(row, path, value) || touched;
  }
  return touched;
}

export function readRowTextStyle(row: FormGroup): Required<RowTextStyle> {
  const flag = (key: string): boolean =>
    FORMAT_PATHS[key].some(path => row.get(path)?.value === true);
  return { bold: flag('bold'), italic: flag('italic'), underline: flag('underline') };
}
