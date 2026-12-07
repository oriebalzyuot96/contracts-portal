import { computed } from '@angular/core';
import type { RedactionBox, RedactionEditorPorts, RedactionHost } from '../../types/redaction.types';
import { REDACTION_APPLIED_LABEL } from '../../constants/redaction-2.constants';

const REDACT_KIND = 'redact';
/** Adapts the editor (its text tools, engine and page edits) to what the redaction flow needs. */
export function createRedactionHost(editor: RedactionEditorPorts): RedactionHost {
  const boxes = computed<readonly RedactionBox[]>(() =>
    editor.text
      .boxes()
      .filter(box => box.kind === REDACT_KIND)
      .map(box => ({ id: box.id, page: box.page, rect: box.rect }))
  );
  return {
    boxes,
    documentBytes: async () => (await editor.documentBytes()) ?? null,
    removeBox: id => editor.text.remove(id),
    revealBox: id => {
      const box = boxes().find(candidate => candidate.id === id);
      if (!box) return;
      editor.goToPage(box.page);
      editor.text.selectedId.set(id);
    },
    replaceDocument: bytes =>
      editor.replaceDocument({ kind: 'replace', bytes, label: REDACTION_APPLIED_LABEL }, true),
    finish: async ids => {
      ids.forEach(id => editor.text.remove(id));
      if (editor.text.pending() > 0) await editor.text.apply();
    },
    clearHistoryBeforeRedaction: () => editor.clearHistory?.(),
    confirmRewrite: editor.confirmRewrite
      ? () => editor.confirmRewrite?.() ?? Promise.resolve(true)
      : undefined,
  };
}
