import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, NgZone, signal } from '@angular/core';
import { Cancel, scheduleFrame } from '../../../../core/utils/schedule.util';
import { FIELD_GROUPS, FieldType, SIGNER_COLORS, Signer } from '../../../../engine/fields';
import { FieldsTab } from '../../../../core/enums/fields-tab.enum';
import { EditorSessionService } from '../../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../../core/services/feedback/feedback.service';
import { FieldsUiService } from '../../../../core/services/fields-ui/fields-ui.service';
import { RecipientsService } from '../../../../core/services/recipients/recipients.service';
import { FALLBACK_SIGNER_COLOR, FIELD_ICON } from '../../../../shared/constants/field-ui.constants';
import { FieldGroupLabelPipe } from '../../../../shared/pipes/field-group-label.pipe';
import { FieldTypeLabelPipe } from '../../../../shared/pipes/field-type-label.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { Avatar } from '../../../../shared/ui/avatar/avatar.component';
import { Button } from '../../../../shared/ui/button/button.component';
import { Icon } from '../../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../../shared/ui/text-field/text-field.component';

/** Pointer travel before a press becomes a drag. */
const DRAG_THRESHOLD = 6;

/**
 * Recipients and the field types to place: drag a type onto a page, or tap it to add it to the
 * page in view. Dragging a recipient onto a field assigns the field to them.
 */
@Component({
  selector: 'dc-wce-field-palette',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar, Button, Icon, IconButton, TextField, TranslatePipe, FieldTypeLabelPipe, FieldGroupLabelPipe],
  templateUrl: './field-palette.component.html',
  styleUrl: './field-palette.component.scss',
})
export class FieldPalette {
  private readonly session = inject(EditorSessionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly ui = inject(FieldsUiService);
  private readonly feedback = inject(FeedbackService);
  private readonly zone = inject(NgZone);
  /** The host's form owns the recipients: they are picked here, not added, renamed or removed. */
  protected readonly fixedRecipients = inject(RecipientsService).hostOwned;

  protected readonly groups = FIELD_GROUPS;
  protected readonly icons = FIELD_ICON;
  protected readonly detected = signal<number | null>(null);
  /** Name typed for a new recipient. */
  protected readonly draft = signal('');
  private suppressClick = false;

  protected readonly store = computed(() => {
    this.session.fieldTick();
    return this.session.viewRef()?.store ?? null;
    // The store is the same object after every change: never equal, so readers re-run on each tick.
  }, { equal: () => false });
  protected readonly signers = computed<Signer[]>(() => [...(this.store()?.signers ?? [])]);
  protected readonly activeId = computed(() => this.store()?.activeSigner ?? '');
  protected readonly signerColor = computed(() => this.store()?.signer(this.activeId())?.color ?? FALLBACK_SIGNER_COLOR);

  protected pick(s: Signer) {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    const store = this.store();
    if (!store) return;
    store.activeSigner = s.id;
    this.session.refreshFields();
  }

  protected rename(s: Signer, name: string) {
    const v = name.trim();
    if (v && v !== s.name) this.store()?.renameSigner(s.id, v);
  }

  protected remove(s: Signer) {
    this.store()?.removeSigner(s.id);
  }

  protected addSigner() {
    const store = this.store();
    const v = this.draft().trim();
    if (!store || !v) return;
    store.activeSigner = store.addSigner(v, SIGNER_COLORS[store.signers.length % SIGNER_COLORS.length]).id;
    this.draft.set('');
    this.session.refreshFields();
  }

  protected detect() {
    const view = this.session.view;
    if (view) this.detected.set(view.detectFields());
  }

  /** Enter or Space adds to the page in view. */
  protected keyAdd(e: Event, type: FieldType) {
    e.preventDefault();
    this.add(type);
  }

  private add(type: FieldType) {
    const view = this.session.view;
    if (!view) return;
    view.addField(type);
    this.placed();
  }

  private placed() {
    this.session.view?.focus();
    this.ui.tab.set(FieldsTab.Inspector);
    this.ui.closeSheet();
  }

  /**
   * Drag onto a page, or a plain press to add to the page in view. The pointer is captured by the
   * pressed item, so the move and release arrive here without document listeners.
   */
  protected startDrag(e: PointerEvent, type: FieldType) {
    const item = e.currentTarget;
    const view = this.session.view;
    if (e.button !== 0 || !(item instanceof HTMLElement) || !view) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY };
    let ghost: HTMLElement | null = null;
    let target: HTMLElement | null = null;
    const mark = (page: HTMLElement | null) => {
      if (page === target) return;
      target?.classList.remove('dx-drop-target');
      page?.classList.add('dx-drop-target');
      target = page;
    };
    const move = (ev: PointerEvent) => {
      if (!ghost && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > DRAG_THRESHOLD) {
        ghost = item.cloneNode(true) as HTMLElement;
        ghost.classList.add('wce-drag-ghost');
        ghost.style.width = `${item.offsetWidth}px`;
        ghost.style.setProperty('--signer', this.signerColor());
        (this.host.nativeElement.closest('.wce-root') ?? document.body).appendChild(ghost);
        this.ui.dragging.set(true);
      }
      if (!ghost) return;
      // Viewport maths for the fixed drag ghost.
      ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -50%) rotate(-2deg)`;
      mark(view.pageElementAt(ev.clientX, ev.clientY));
    };
    const up = (ev: PointerEvent) =>
      this.zone.run(() => {
        item.removeEventListener('pointermove', move);
        item.removeEventListener('pointerup', up);
        item.removeEventListener('pointercancel', up);
        if (item.hasPointerCapture(ev.pointerId)) item.releasePointerCapture(ev.pointerId);
        mark(null);
        this.ui.dragging.set(false);
        if (ghost) {
          ghost.remove();
          if (ev.type === 'pointerup') view.dropField(type, ev.clientX, ev.clientY);
        } else if (ev.type === 'pointerup') view.addField(type);
        this.placed();
      });
    item.setPointerCapture(e.pointerId);
    this.listenOutside(item, move, up);
  }

  /** Pointer moves during a drag only move the ghost, so they are heard outside zone.js. */
  private listenOutside(
    item: HTMLElement,
    move: (ev: PointerEvent) => void,
    up: (ev: PointerEvent) => void
  ) {
    this.zone.runOutsideAngular(() => {
      item.addEventListener('pointermove', move);
      item.addEventListener('pointerup', up);
      item.addEventListener('pointercancel', up);
    });
  }

  /** Dragging a recipient onto a field gives it (or the whole selection it belongs to) to them. */
  protected startSignerDrag(e: PointerEvent, s: Signer) {
    const item = e.currentTarget;
    const store = this.store();
    if (e.button !== 0 || !(item instanceof HTMLElement) || !store) return;
    const start = { x: e.clientX, y: e.clientY };
    let ghost: HTMLElement | null = null;
    let target: HTMLElement | null = null;
    const mark = (field: HTMLElement | null) => {
      if (field === target) return;
      target?.classList.remove('dx-assign-target');
      field?.classList.add('dx-assign-target');
      target = field;
    };
    /** The field under the pointer is looked up once a frame, at the latest pointer position. */
    let last = start;
    let pending: Cancel | null = null;
    const hitTest = () => {
      pending = null;
      const hit = document.elementsFromPoint(last.x, last.y).map((n) => n.closest<HTMLElement>('.dx-field')).find(Boolean) ?? null;
      mark(hit);
    };
    const move = (ev: PointerEvent) => {
      if (!ghost && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > DRAG_THRESHOLD) {
        ghost = document.createElement('div');
        ghost.className = 'wce-signer-ghost';
        ghost.textContent = s.name;
        ghost.style.setProperty('--signer', s.color);
        (this.host.nativeElement.closest('.wce-root') ?? document.body).appendChild(ghost);
        this.ui.dragging.set(true);
      }
      if (!ghost) return;
      ev.preventDefault();
      // Viewport maths for the fixed drag ghost.
      ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -130%)`;
      last = { x: ev.clientX, y: ev.clientY };
      pending ??= scheduleFrame(hitTest);
    };
    const up = (ev: PointerEvent) =>
      this.zone.run(() => {
        item.removeEventListener('pointermove', move);
        item.removeEventListener('pointerup', up);
        item.removeEventListener('pointercancel', up);
        if (item.hasPointerCapture(ev.pointerId)) item.releasePointerCapture(ev.pointerId);
        if (pending) {
          pending();
          hitTest();
        }
        this.ui.dragging.set(false);
        if (!ghost) return;
        ghost.remove();
        this.suppressClick = true;
        const id = target?.dataset['id'];
        mark(null);
        if (!id || ev.type !== 'pointerup') return;
        const ids = store.selection.has(id) ? [...store.selection] : [id];
        store.update(ids, () => ({ signerId: s.id }));
        this.feedback.info('WORD_EDITOR_ASSIGNED_TO', { n: ids.length, name: s.name });
      });
    item.setPointerCapture(e.pointerId);
    this.listenOutside(item, move, up);
  }
}
