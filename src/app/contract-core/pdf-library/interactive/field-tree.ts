/**
 * Walks /AcroForm /Fields into typed fields. The walk follows /Kids only (never /Parent), visits
 * each dictionary once and stops at the depth and node ceilings, so cyclic trees end.
 */
import { PdfArray, PdfDict, PdfRef, type PdfObject } from '../objects';
import type { FieldTreeResult } from '../types/interactive-acroform.types';
import { FieldFlag } from '../enums/interactive-field-flag.enum';
import { PdfButton, PdfCheckBox, PdfRadioGroup } from './fields/button-fields';
import { PdfComboBox, PdfListBox } from './fields/choice-fields';
import { PdfWidget, type PdfField } from './fields/field';
import { PdfSignatureField, PdfUnknownField } from './fields/other-fields';
import { PdfTextField } from './fields/text-field';
import type { PdfForm } from './form';
import { textOf } from './shared';
import { INTERACTIVE_LIMITS } from '../constants/interactive-2.constants';
import type { PendingWidget } from '../models/interactive-pending-widget.model';

function makeField(
  form: PdfForm,
  dict: PdfDict,
  ref: PdfRef | undefined,
  name: string,
  chain: PdfDict[]
): PdfField {
  const type = chain.find(node => node.has('FT'))?.name('FT');
  const flags = chain.find(node => node.has('Ff'))?.number('Ff') ?? 0;
  const args: [PdfForm, PdfDict, PdfRef | undefined, string, PdfDict[], PdfWidget[]] = [
    form,
    dict,
    ref,
    name,
    chain,
    [],
  ];
  switch (type) {
    case 'Tx':
      return new PdfTextField(...args);
    case 'Btn':
      if (flags & FieldFlag.PushButton) return new PdfButton(...args);
      if (flags & FieldFlag.Radio) return new PdfRadioGroup(...args);
      return new PdfCheckBox(...args);
    case 'Ch':
      return flags & FieldFlag.Combo ? new PdfComboBox(...args) : new PdfListBox(...args);
    case 'Sig':
      return new PdfSignatureField(...args);
    default:
      return new PdfUnknownField(...args);
  }
}

const isFieldNode = (kid: PdfDict) =>
  kid.has('T') || kid.has('Kids') || (kid.has('FT') && kid.name('Subtype') !== 'Widget');
export function readFieldTree(form: PdfForm): FieldTreeResult {
  const result: FieldTreeResult = { fields: [], truncated: false };
  const roots = form.acroForm()?.lookupMaybe('Fields', PdfArray);
  if (!roots) return result;
  const context = form.doc.context;
  const seen = new Set<PdfDict>();
  let visited = 0;

  const walk = (
    item: PdfObject | undefined,
    ancestors: PdfDict[],
    prefix: string,
    depth: number
  ) => {
    const dict = context.lookupMaybe(item, PdfDict);
    if (!dict) return;
    if (
      seen.has(dict) ||
      depth > INTERACTIVE_LIMITS.maxTreeDepth ||
      ++visited > INTERACTIVE_LIMITS.maxFieldNodes
    ) {
      result.truncated = true;
      return;
    }
    seen.add(dict);
    const partial = textOf(dict.lookup('T'));
    const name = partial === undefined ? prefix : prefix ? `${prefix}.${partial}` : partial;
    const chain = [dict, ...ancestors];
    const kids = dict.lookupMaybe('Kids', PdfArray);
    const pending: PendingWidget[] = [];
    const childFields: PdfObject[] = [];
    const limit = Math.min(kids?.size() ?? 0, INTERACTIVE_LIMITS.maxFieldNodes);
    for (let i = 0; i < limit; i++) {
      const kidItem = kids!.get(i)!;
      const kid = context.lookupMaybe(kidItem, PdfDict);
      if (!kid) continue;
      if (isFieldNode(kid)) childFields.push(kidItem);
      else if (seen.has(kid)) result.truncated = true;
      else {
        seen.add(kid);
        pending.push({ ref: kidItem instanceof PdfRef ? kidItem : undefined, dict: kid });
      }
    }
    for (const child of childFields) walk(child, chain, name, depth + 1);
    if (childFields.length && !pending.length) return;
    const ref = item instanceof PdfRef ? item : undefined;
    const field = makeField(form, dict, ref, name, chain);
    const merged = !childFields.length && !pending.length;
    if (merged && (dict.name('Subtype') === 'Widget' || dict.has('Rect'))) {
      field.widgets.push(new PdfWidget(field, dict, ref));
    }
    for (const kid of pending) field.widgets.push(new PdfWidget(field, kid.dict, kid.ref));
    result.fields.push(field);
  };

  const limit = Math.min(roots.size(), INTERACTIVE_LIMITS.maxFieldNodes);
  for (let i = 0; i < limit; i++) walk(roots.get(i), [], '', 0);
  return result;
}
