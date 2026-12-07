import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { SignerProgress } from './models/signer-progress.model';

/** How many of the required fields the signer has filled; fields that are not theirs to fill are left out. */
export function signerProgress(
  fields: readonly FieldInterfaceNew[],
  isFilled: (field: FieldInterfaceNew) => boolean,
  skip: (field: FieldInterfaceNew) => boolean = () => false
): SignerProgress {
  let done = 0;
  let total = 0;
  for (const field of fields) {
    if (!field.required || skip(field)) continue;
    total++;
    if (isFilled(field)) done++;
  }
  return { done, total };
}
