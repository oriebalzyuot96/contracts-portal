import type { TourStep } from '@contract-core/word/shared/ui/tour/tour.types';


/**
 * The PDF editor's guided tour, in reading order. A step whose target is not on screen is left out,
 * so each screen (upload, template, view) only explains what it actually offers.
 */
export const PDF_EDITOR_TOUR_STEPS: readonly TourStep[] = [
  {
    target: '[data-tour="pdf-toolbar"]',
    title: 'PDF_EDITOR_TOUR_TOOLBAR_TITLE',
    text: 'PDF_EDITOR_TOUR_TOOLBAR_TEXT',
  },
  {
    target: '[data-tour="pdf-page-nav"]',
    title: 'PDF_EDITOR_TOUR_PAGES_TITLE',
    text: 'PDF_EDITOR_TOUR_PAGES_TEXT',
  },
  {
    target: '[data-tour="pdf-zoom"]',
    title: 'PDF_EDITOR_TOUR_ZOOM_TITLE',
    text: 'PDF_EDITOR_TOUR_ZOOM_TEXT',
  },
  {
    target: '[data-tour="read-aloud"]',
    title: 'PDF_READ_ALOUD_TOUR_TITLE',
    text: 'PDF_READ_ALOUD_TOUR_TEXT',
  },
  {
    target: '[data-tour="reader-view"]',
    title: 'PDF_READER_VIEW_TOUR_TITLE',
    text: 'PDF_READER_VIEW_TOUR_TEXT',
  },
  {
    target: '[data-tour="sheet-theme"]',
    title: 'SHEET_THEME_TOUR_TITLE',
    text: 'SHEET_THEME_TOUR_TEXT',
  },
  {
    target: '[data-tour="pdf-edit-toggle"]',
    title: 'PDF_EDITOR_TOUR_EDIT_TITLE',
    text: 'PDF_EDITOR_TOUR_EDIT_TEXT',
  },
  {
    target: '[data-tour="pdf-edit-ribbon"]',
    title: 'PDF_EDITOR_TOUR_RIBBON_TITLE',
    text: 'PDF_EDITOR_TOUR_RIBBON_TEXT',
  },
  {
    target: '[data-tour="pdf-format-bar"]',
    title: 'PDF_EDITOR_TOUR_FORMAT_TITLE',
    text: 'PDF_EDITOR_TOUR_FORMAT_TEXT',
  },
  {
    target: '[data-tour="pdf-draw-field"]',
    title: 'PDF_EDITOR_TOUR_DRAW_TITLE',
    text: 'PDF_EDITOR_TOUR_DRAW_TEXT',
  },
  {
    target: '[data-tour="pdf-ocr"]',
    title: 'PDF_EDITOR_TOUR_OCR_TITLE',
    text: 'PDF_EDITOR_TOUR_OCR_TEXT',
  },
  {
    target: '[data-tour="pdf-menu"]',
    title: 'PDF_EDITOR_TOUR_MENU_TITLE',
    text: 'PDF_EDITOR_TOUR_MENU_TEXT',
  },
  {
    target: '[data-tour="pdf-page-rail"]',
    title: 'PDF_EDITOR_TOUR_RAIL_TITLE',
    text: 'PDF_EDITOR_TOUR_RAIL_TEXT',
  },
  {
    target: '[data-tour="pdf-fields-list"]',
    title: 'PDF_EDITOR_TOUR_FIELDS_TITLE',
    text: 'PDF_EDITOR_TOUR_FIELDS_TEXT',
  },
  {
    target: '[data-tour="pdf-field-tools"]',
    title: 'PDF_EDITOR_TOUR_FIELD_TOOLS_TITLE',
    text: 'PDF_EDITOR_TOUR_FIELD_TOOLS_TEXT',
  },
  {
    target: '[data-tour="pdf-tools-panel"]',
    title: 'PDF_EDITOR_TOUR_TOOLS_TITLE',
    text: 'PDF_EDITOR_TOUR_TOOLS_TEXT',
  },
  {
    target: '#recipient-list-panel',
    title: 'PDF_EDITOR_TOUR_RECIPIENTS_TITLE',
    text: 'PDF_EDITOR_TOUR_RECIPIENTS_TEXT',
  },
  {
    // The list of fields to add is a different component on the template, upload and contract screens.
    target: 'dc-editor-template-field-panel, dc-editor-tag-actions-panel, dc-field-actions-panel',
    title: 'PDF_EDITOR_TOUR_PALETTE_TITLE',
    text: 'PDF_EDITOR_TOUR_PALETTE_TEXT',
  },
];
