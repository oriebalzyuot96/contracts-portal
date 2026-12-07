import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ContractToolsService } from '../../../core/services/contract-tools/contract-tools.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { findConditionals } from '../../../engine/conditions';
import { Block, paragraphText, walkParagraphs } from '../../../engine/model';
import { strongDirection } from '../../../engine/direction';
import type { Badge } from './models/condition-badges.model';

/**
 * A small badge in the margin beside each conditional clause, naming its rule. The layer lives in
 * the scrolling page host (the shell moves it there), so badges scroll with the pages.
 */
@Component({
  selector: 'dc-wce-condition-badges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './condition-badges.component.html',
  styleUrl: './condition-badges.component.scss',
  host: { class: 'wce-cond-layer', 'aria-hidden': 'true' },
})
export class ConditionBadges {
  private readonly session = inject(EditorSessionService);
  private readonly tools = inject(ContractToolsService);

  private known: { body: Block[]; changes: number; conditionals: ReturnType<typeof findConditionals>; byId: Map<number, Block> } | null = null;

  protected readonly badges = computed<Badge[]>(() => {
    this.tools.layoutTick();
    this.session.pageCount();
    this.session.currentPage();
    this.session.zoomPercent();
    this.session.story();
    const { doc, editor, view } = this.session;
    if (!doc || !editor || !view || doc.previewing || this.tools.preview()) return [];
    if (this.known?.body !== doc.body || this.known.changes !== editor.changes) {
      const conditionals = findConditionals(doc.body);
      const byId = new Map<number, Block>();
      if (conditionals.length) {
        const visit = (list: Block[]) =>
          list.forEach(b => {
            byId.set(b.id, b);
            if (b.type === 'tbl') b.rows.forEach(r => r.cells.forEach(c => visit(c.blocks)));
          });
        visit(doc.body);
      }
      this.known = { body: doc.body, changes: editor.changes, conditionals, byId };
    }
    const { conditionals, byId } = this.known;
    if (!conditionals.length) return [];
    const out: Badge[] = [];
    for (const c of conditionals) {
      const first = byId.get(c.blocks[0]);
      const p = first ? [...walkParagraphs([first])][0] : undefined;
      const at = p ? view.anchor({ pid: p.id, off: 0 }) : null;
      if (!p || !at) continue;
      const rtl = strongDirection(paragraphText(p)) === 'rtl';
      out.push({
        key: `${c.blocks[0]}`,
        text: this.tools.ruleText(c.rule),
        top: at.top,
        left: rtl ? at.pageRight - 6 : at.pageLeft + 6,
        rtl,
      });
    }
    return out;
  });
}
