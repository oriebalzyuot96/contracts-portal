import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { fieldKey } from '../../shared/helper/field-key';
import type { MembershipStep } from '../../models/field-store-membership-step.model';
import type { HistoryStep } from '../../types/field-store-history-step.types';
import type { Open } from '../../types/field-store-open.types';
import type { HistoryOutcome } from '../../types/field-store-history-outcome.types';
export function isMembership(step: HistoryStep): step is MembershipStep {
  return !Array.isArray(step);
}

/** The first change a person's gesture causes can wait on a confirmation; later ones follow closely. */
const ADD_WAIT_MS = 10_000;
const REMOVE_WAIT_MS = 60_000;
const FOLLOW_MS = 3_000;
const RESTORE_GUARD_MS = 2_000;

/**
 * Notices adds and deletes the screen makes because of a gesture in the editor, so they become
 * undo steps, and follows the screen while an undo or redo of one is carried out. A change the
 * editor did not ask for is not a step.
 */
export class HostHistory {
  private open: Open | null = null;

  expectAdd(now = Date.now()): void {
    this.open = { mode: 'record', expects: 'added', ids: new Set(), step: null, until: now + ADD_WAIT_MS };
  }

  expectRemove(ids: Iterable<string>, now = Date.now()): void {
    this.open = {
      mode: 'record',
      expects: 'removed',
      ids: new Set([...ids].map(String)),
      step: null,
      until: now + REMOVE_WAIT_MS,
    };
  }

  /** An undo or redo of `step` is about to be sent to the screen. */
  replay(step: MembershipStep, from: 'past' | 'future', now = Date.now()): void {
    const restoring = putsBack(step, from);
    this.open = {
      mode: 'replay',
      step,
      restoring,
      from,
      moved: false,
      at: now,
      until: now + (restoring ? ADD_WAIT_MS : REMOVE_WAIT_MS),
    };
  }

  /** Fields are being put back and have not arrived yet; a second undo now would put them back twice. */
  restoring(now = Date.now()): boolean {
    const open = this.open;
    return open?.mode === 'replay' && open.restoring && !open.moved && now - open.at < RESTORE_GUARD_MS;
  }

  /** The stacks after the screen's fields went from `before` to `after`; null when they stay as they are. */
  settleStacks(
    before: readonly FieldInterfaceNew[],
    after: readonly FieldInterfaceNew[],
    past: readonly HistoryStep[],
    future: readonly HistoryStep[],
    clearsOnOther: boolean,
    limit: number
  ): { past: readonly HistoryStep[]; future: readonly HistoryStep[] } | null {
    const outcome = this.settle(before, after);
    if (outcome.kind === 'push') return { past: [...past, outcome.step].slice(-limit), future: [] };
    if (outcome.kind === 'move') return movedStep(past, future, outcome.step, outcome.from);
    return outcome.kind === 'clear' && clearsOnOther ? { past: [], future: [] } : null;
  }

  /** The screen's fields went from `before` to `after`; says what the history should do about it. */
  settle(
    before: readonly FieldInterfaceNew[],
    after: readonly FieldInterfaceNew[],
    now = Date.now()
  ): HistoryOutcome {
    const open = this.open;
    const was = new Set(before.map(fieldKey));
    const is = new Set(after.map(fieldKey));
    const added = after.filter(field => !was.has(fieldKey(field)));
    const removed = before.filter(field => !is.has(fieldKey(field)));
    if (!added.length && !removed.length) return { kind: open && open.until >= now ? 'keep' : 'clear' };
    if (!open || open.until < now) {
      this.open = null;
      return { kind: 'clear' };
    }
    return open.mode === 'record'
      ? this.settleRecord(open, added, removed, now)
      : this.settleReplay(open, added, removed, now);
  }

  private settleRecord(
    open: Extract<Open, { mode: 'record' }>,
    added: FieldInterfaceNew[],
    removed: FieldInterfaceNew[],
    now: number
  ): HistoryOutcome {
    const fits =
      open.expects === 'added'
        ? added.length > 0 && !removed.length
        : removed.length > 0 && !added.length && removed.every(f => open.ids.has(fieldKey(f)));
    if (!fits) {
      this.open = null;
      return { kind: 'clear' };
    }
    const fields = open.expects === 'added' ? added : removed;
    open.until = now + FOLLOW_MS;
    if (open.step) {
      open.step.fields.push(...fields);
      return { kind: 'keep' };
    }
    open.step = { kind: open.expects, fields: [...fields] };
    return { kind: 'push', step: open.step };
  }

  private settleReplay(
    open: Extract<Open, { mode: 'replay' }>,
    added: FieldInterfaceNew[],
    removed: FieldInterfaceNew[],
    now: number
  ): HistoryOutcome {
    const fits = open.restoring ? added.length > 0 && !removed.length : removed.length > 0 && !added.length;
    if (!fits) {
      this.open = null;
      return { kind: 'clear' };
    }
    open.until = now + FOLLOW_MS;
    if (open.restoring) {
      if (open.moved) open.step.fields.push(...added);
      else open.step.fields = [...added];
    }
    if (open.moved) return { kind: 'keep' };
    open.moved = true;
    return { kind: 'move', step: open.step, from: open.from };
  }
}

/** Undoing a removal or redoing an add puts fields back; the other two take them away. */
export function putsBack(step: MembershipStep, from: 'past' | 'future'): boolean {
  return (from === 'past') === (step.kind === 'removed');
}

/** Putting fields back needs them to be gone, and taking them away needs one of them to be here. */
export function replayable(
  step: MembershipStep,
  from: 'past' | 'future',
  isHere: (field: FieldInterfaceNew) => boolean
): boolean {
  const here = step.fields.filter(isHere).length;
  return putsBack(step, from) ? here === 0 : here > 0;
}

/** The stacks after a step went from one to the other. */
export function movedStep(
  past: readonly HistoryStep[],
  future: readonly HistoryStep[],
  step: MembershipStep,
  from: 'past' | 'future'
): { past: readonly HistoryStep[]; future: readonly HistoryStep[] } {
  return from === 'past'
    ? { past: past.filter(other => other !== step), future: [step, ...future] }
    : { past: [...past, step], future: future.filter(other => other !== step) };
}
