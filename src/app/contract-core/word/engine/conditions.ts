import { Block, cloneBlocks, newParagraph, Wrap } from './model';
import { attr, child, make, W_NS } from './xml';
import { RuleOp } from './conditions.enum';

export { RuleOp };

/**
 * Conditional clauses: a block range in a content control (w:sdt) whose w:tag holds the rule as
 * JSON behind a fixed prefix, so Word keeps the control and the server can apply the rule when
 * contracts are generated.
 */
export interface ClauseRule {
  variable: string;
  op: RuleOp;
  /** Compared as a number when both sides are numbers, otherwise as trimmed, case-folded text. */
  value: string;
}

export const RULE_OPS: readonly RuleOp[] = [
  RuleOp.Eq,
  RuleOp.Ne,
  RuleOp.Gt,
  RuleOp.Lt,
  RuleOp.Empty,
];
const TAG_PREFIX = 'wce-if:';
const VARIABLE = /^[\p{L}\p{N}_.-]{1,80}$/u;

export type RuleValues = Record<string, string | number | null | undefined>;

export function validRule(r: ClauseRule): boolean {
  return (
    VARIABLE.test(r.variable) &&
    RULE_OPS.includes(r.op) &&
    (r.op === RuleOp.Empty || r.value.trim().length > 0)
  );
}

const asNumber = (v: string): number | null => {
  const s = v.replace(/[,٬\s]/g, '').replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));
  return s !== '' && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
};

/** True when the clause stays: its variable's value passes the rule. */
export function evaluateRule(rule: ClauseRule, values: RuleValues): boolean {
  const raw = values[rule.variable];
  const text = raw === null || raw === undefined ? '' : String(raw).trim();
  if (rule.op === RuleOp.Empty) return text === '';
  const a = asNumber(text);
  const b = asNumber(rule.value);
  if (rule.op === RuleOp.Gt || rule.op === RuleOp.Lt) {
    if (a === null || b === null) return false;
    return rule.op === RuleOp.Gt ? a > b : a < b;
  }
  const same =
    a !== null && b !== null ? a === b : text.toLowerCase() === rule.value.trim().toLowerCase();
  return rule.op === RuleOp.Eq ? same : !same;
}

/** The rule as written in the w:tag. */
export function ruleTag(rule: ClauseRule): string {
  return TAG_PREFIX + JSON.stringify({ v: rule.variable, op: rule.op, val: rule.value });
}

const ruleTags = new Map<string, ClauseRule | null>();

/** The rule a tag holds. Every wrapper of every paragraph asks again on each pass, so tags are parsed once. */
export function parseRuleTag(tag: string | null): ClauseRule | null {
  if (!tag?.startsWith(TAG_PREFIX)) return null;
  if (ruleTags.has(tag)) {
    const known = ruleTags.get(tag)!;
    return known && { ...known };
  }
  const rule = readRuleTag(tag);
  if (ruleTags.size >= 512) ruleTags.clear();
  ruleTags.set(tag, rule);
  return rule && { ...rule };
}

function readRuleTag(tag: string): ClauseRule | null {
  try {
    const o: unknown = JSON.parse(tag.slice(TAG_PREFIX.length));
    if (!o || typeof o !== 'object') return null;
    const { v, op, val } = o as Record<string, unknown>;
    const rule = {
      variable: String(v ?? ''),
      op: op as RuleOp,
      value: typeof val === 'string' || typeof val === 'number' ? String(val) : '',
    };
    return validRule(rule) ? rule : null;
  } catch {
    return null;
  }
}

/** The rule of a wrapper chain's innermost conditional control, with that wrapper. */
export function conditionOf(wrap: Wrap | null): { wrap: Wrap; rule: ClauseRule } | null {
  for (let w = wrap; w; w = w.parent) {
    if (w.el.localName !== 'sdt' || w.el.namespaceURI !== W_NS) continue;
    const rule = parseRuleTag(attr(child(child(w.el, 'sdtPr'), 'tag'), 'val'));
    if (rule) return { wrap: w, rule };
  }
  return null;
}

let nextId = Math.floor(Math.random() * 1e8) + 5e8;

/**
 * A block-level w:sdt for a rule (17.5.2: w:sdtPr with w:alias, w:tag and w:id, then an empty
 * w:sdtContent the serializer fills). The alias is what Word shows on the control.
 */
export function ruleWrap(rule: ClauseRule, alias: string, parent: Wrap | null): Wrap {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  pr.append(
    make('alias', { val: alias }),
    make('tag', { val: ruleTag(rule) }),
    make('id', { val: String(++nextId) })
  );
  sdt.append(pr, make('sdtContent'));
  return { el: sdt, parent };
}

/** The same control with another rule. */
export function withRule(wrap: Wrap, rule: ClauseRule): Wrap {
  const el = wrap.el.cloneNode(true) as Element;
  child(child(el, 'sdtPr'), 'tag')?.setAttributeNS(W_NS, 'w:val', ruleTag(rule));
  return { el, parent: wrap.parent };
}

export interface ConditionalRange {
  wrap: Wrap;
  rule: ClauseRule;
  /** Ids of the top-level blocks (of their list) inside the control. */
  blocks: number[];
}

/** Every conditional block range, in document order, tables' cells included. */
export function findConditionals(blocks: Block[]): ConditionalRange[] {
  const out = new Map<Wrap, ConditionalRange>();
  const visit = (list: Block[]) => {
    for (const b of list) {
      const c = conditionOf(b.wrap);
      if (c) {
        const range = out.get(c.wrap) ?? { wrap: c.wrap, rule: c.rule, blocks: [] };
        range.blocks.push(b.id);
        out.set(c.wrap, range);
      }
      if (b.type === 'tbl') for (const r of b.rows) for (const cell of r.cells) visit(cell.blocks);
    }
  };
  visit(blocks);
  return [...out.values()];
}

/** Every variable a rule tests, once each. */
export function ruleVariables(blocks: Block[]): string[] {
  return [...new Set(findConditionals(blocks).map(c => c.rule.variable))];
}

/**
 * A copy of the blocks with the conditional ranges whose rule fails left out, for previewing a
 * generated contract. A table cell keeps at least one paragraph, as Word requires.
 */
export function applyRules(blocks: Block[], values: RuleValues): Block[] {
  const keep = (list: Block[]): Block[] => {
    const out: Block[] = [];
    for (const b of list) {
      let hidden = false;
      for (let w = b.wrap; w && !hidden; w = w.parent) {
        const c = conditionOf(w);
        if (c && c.wrap === w && !evaluateRule(c.rule, values)) hidden = true;
      }
      if (hidden) continue;
      if (b.type === 'tbl') {
        for (const r of b.rows)
          for (const cell of r.cells) {
            const kept = keep(cell.blocks);
            cell.blocks = kept.some(x => x.type === 'p') ? kept : [...kept, newParagraph()];
          }
      }
      out.push(b);
    }
    return out;
  };
  return keep(cloneBlocks(blocks));
}
