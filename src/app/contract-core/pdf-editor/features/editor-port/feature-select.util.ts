import type { FeatureSelectOption } from '../../types/editor-port-feature-select.types';

/** Dropdown options for `values`, each shown by its translation key in `keys`. */
export function featureOptions<T extends string | number>(
  values: readonly T[],
  keys: Readonly<Record<T, string>>
): readonly FeatureSelectOption[] {
  return values.map(value => ({ value, key: keys[value] }));
}
