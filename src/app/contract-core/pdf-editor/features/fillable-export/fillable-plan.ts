import { FillableKind } from '../../enums/fillable-export-fillable-kind.enum';
import { FillableWarning } from '../../enums/fillable-export-fillable-warning.enum';
import type {
  EditorFieldSource,
  EditorFormField,
  FillableLibrary,
  FillablePlan,
  FillablePlanItem,
} from '../../types/fillable-export.types';

const CHOICE_KINDS: ReadonlySet<FillableKind> = new Set([
  FillableKind.Dropdown,
  FillableKind.RadioGroup,
]);
const SIGNING_KINDS: ReadonlySet<FillableKind> = new Set([
  FillableKind.Signature,
  FillableKind.Initials,
]);

const KIND_ORDER: readonly FillableKind[] = Object.values(FillableKind);

function onPage(field: EditorFormField, pageCount: number): boolean {
  return (
    Number.isInteger(field.page) &&
    field.page >= 0 &&
    field.page < pageCount &&
    field.size.width > 0 &&
    field.size.height > 0
  );
}

function planItem(
  field: EditorFormField,
  library: Pick<FillableLibrary, 'kindOf'>,
  source: Pick<EditorFieldSource, 'typeLabel'>,
  pageCount: number
): FillablePlanItem {
  const warnings: FillableWarning[] = [];
  let kind = library.kindOf(field);
  if (kind === null) {
    warnings.push(FillableWarning.NotRepresentable);
  } else if (!onPage(field, pageCount)) {
    warnings.push(FillableWarning.OffPage);
    kind = null;
  } else if (CHOICE_KINDS.has(kind) && !field.options?.length) {
    warnings.push(FillableWarning.NoOptions);
    kind = null;
  }
  const description = field.description?.trim() ?? '';
  if (kind !== null) {
    if (SIGNING_KINDS.has(kind)) warnings.push(FillableWarning.EmptySignature);
    if (kind === FillableKind.Date) warnings.push(FillableWarning.DateAsText);
    if (!description && !field.format) warnings.push(FillableWarning.TypeNameTooltip);
  }
  return {
    id: field.id,
    pageIndex: field.page,
    label: description || source.typeLabel(field),
    kind,
    required: !!field.required,
    readOnly: !!field.immutable,
    warnings,
  };
}

/** What a fillable export will write for each editor field, and what it has to leave out. */
export function planFillableExport(
  fields: readonly EditorFormField[],
  library: Pick<FillableLibrary, 'kindOf'>,
  source: Pick<EditorFieldSource, 'typeLabel'>,
  pageCount: number
): FillablePlan {
  const items = fields.map(field => planItem(field, library, source, pageCount));
  const written = items.filter(item => item.kind !== null);
  return {
    items,
    written: written.length,
    leftOut: items.length - written.length,
    required: written.filter(item => item.required).length,
    readOnly: written.filter(item => item.readOnly).length,
    byKind: KIND_ORDER.map(kind => ({
      kind,
      count: written.filter(item => item.kind === kind).length,
    })).filter(entry => entry.count > 0),
    flagged: items.filter(item => item.warnings.length > 0),
  };
}

/**
 * The fields to hand to the library: the ones the plan writes, each with the tooltip the plan
 * shows (its label, or its type name when it has none).
 */
export function fieldsToWrite(
  fields: readonly EditorFormField[],
  plan: FillablePlan
): EditorFormField[] {
  const planned = new Map(plan.items.map(item => [item.id, item]));
  return fields.flatMap(field => {
    const item = planned.get(field.id);
    if (!item || item.kind === null) return [];
    return [
      field.description?.trim() || field.format ? field : { ...field, description: item.label },
    ];
  });
}
