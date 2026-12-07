import { t } from './i18n';
import { PartType } from './document.types.enum';
import { PART_EDGE_LABELS } from './part-edges.constants';

function variant(type: PartType, evenAndOdd: boolean): keyof typeof PART_EDGE_LABELS {
  if (type === PartType.First) return 'first';
  if (type === PartType.Even) return 'even';
  return evenAndOdd ? 'odd' : 'default';
}

function edge(overlay: HTMLElement, cls: string, label: string) {
  let e = overlay.querySelector<HTMLElement>(':scope > .' + cls);
  if (!e) {
    e = document.createElement('div');
    e.className = 'dx-part-edge ' + cls;
    e.setAttribute('aria-hidden', 'true');
    overlay.appendChild(e);
  }
  if (e.dataset['label'] !== label) e.dataset['label'] = label;
}

/**
 * Word's dashed header bottom and footer top edges, each with its name, on a page's overlay while a
 * header or footer is edited; `type` null takes them away.
 */
export function showPartEdges(overlay: HTMLElement, type: PartType | null, evenAndOdd: boolean) {
  if (type === null) {
    for (const e of overlay.querySelectorAll(':scope > .dx-part-edge')) e.remove();
    return;
  }
  const labels = PART_EDGE_LABELS[variant(type, evenAndOdd)];
  edge(overlay, 'dx-part-head', t(labels.header));
  edge(overlay, 'dx-part-foot', t(labels.footer));
}
