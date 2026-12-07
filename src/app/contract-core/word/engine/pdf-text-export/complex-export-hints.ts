import { FallbackReason } from './pdf-text-export.enum';
import type { TextExportReport } from './pdf-text-export.types';

/** Distinct U+xxxx codes from SymbolFont fallback lines (for extending symbol-font-translate). */
export function unmappedCodesFromReport(report: TextExportReport): string[] {
  const codes = new Set<string>();
  for (const f of report.fallbacks) {
    if (f.reason !== FallbackReason.SymbolFont) continue;
    const tail = f.detail.includes(':') ? f.detail.split(':').slice(1).join(':').trim() : f.detail;
    for (const token of tail.split(/\s+/)) if (/^U\+[0-9A-F]{4,6}$/i.test(token)) codes.add(token.toUpperCase());
  }
  return [...codes].sort();
}

/** Short, human-readable hints for `/convert` when a template is not fully client-complete. */
export function complexExportHints(report: TextExportReport, maxItems = 6): string {
  const parts: string[] = [];
  const byReason = new Map<FallbackReason, number>();
  for (const f of report.fallbacks) byReason.set(f.reason, (byReason.get(f.reason) ?? 0) + 1);
  const symbol = byReason.get(FallbackReason.SymbolFont);
  const glyph = byReason.get(FallbackReason.MissingGlyph);
  const pict = byReason.get(FallbackReason.PictureUnavailable);
  if (symbol) parts.push(`symbol-font:${symbol}`);
  if (glyph) parts.push(`missing-glyphs:${glyph}`);
  if (pict) parts.push(`pictures:${pict}`);
  if (report.rasterPages.length) parts.push(`raster-pages:${report.rasterPages.join(',')}`);
  const details = report.fallbacks
    .filter(f => f.reason === FallbackReason.SymbolFont || f.reason === FallbackReason.MissingGlyph)
    .slice(0, maxItems)
    .map(f => `p${f.page} ${f.detail}`);
  if (details.length) parts.push(details.join('; '));
  if (report.notdef.length) {
    const sample = report.notdef.slice(0, maxItems).join('');
    parts.push(`notdef:${sample}${report.notdef.length > maxItems ? '…' : ''}`);
  }
  return parts.join(' | ');
}