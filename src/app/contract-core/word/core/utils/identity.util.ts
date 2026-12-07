const ids = new WeakMap<object, number>();
let nextIdentity = 1;

/** A number that changes when the object is replaced, for state the engine swaps rather than edits. */
export function identity(o: object | null): number {
  if (!o) return 0;
  let id = ids.get(o);
  if (!id) ids.set(o, (id = nextIdentity++));
  return id;
}
