/** Whether the fields now differ from the `baseline` (id to signature) taken at the last load or save. */
export function hasUnsavedEdits(
  baseline: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>
): boolean {
  if (baseline.size !== current.size) return true;
  for (const [id, signature] of current) {
    if (baseline.get(id) !== signature) return true;
  }
  return false;
}

/** Asks the browser to confirm leaving the page when `unsaved`; returns whether it did. */
export function guardUnload(event: BeforeUnloadEvent, unsaved: boolean): boolean {
  if (!unsaved) return false;
  event.preventDefault();
  event.returnValue = '';
  return true;
}
