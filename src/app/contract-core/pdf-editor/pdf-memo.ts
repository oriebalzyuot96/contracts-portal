/**
 * Remembers a value worked out from an object for as long as that same object lives. Fields are
 * replaced, never changed in place, so a field that was not edited keeps its signature and only
 * the edited ones are worked out again.
 */
export function cachedPerObject<T extends object, R>(compute: (value: T) => R): (value: T) => R {
  const known = new WeakMap<T, R>();
  return value => {
    if (known.has(value)) return known.get(value) as R;
    const result = compute(value);
    known.set(value, result);
    return result;
  };
}

/** Items by page, each page's items in their original order. */
export function groupByPage<T>(items: readonly T[], pageOf: (item: T) => number): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const item of items) {
    const page = pageOf(item);
    const list = map.get(page);
    if (list) list.push(item);
    else map.set(page, [item]);
  }
  return map;
}
