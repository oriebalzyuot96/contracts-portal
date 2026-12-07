import { TourStep } from '../../shared/ui/tour/tour.types';

/** The contract editor's first-visit tour, in reading order. Steps whose target is not on screen are left out. */
export const CONTRACT_TOUR_STEPS: readonly TourStep[] = [
  {
    target: '.wce-contract-doc',
    title: 'WORD_EDITOR_TOUR_DOC_TITLE',
    text: 'WORD_EDITOR_TOUR_DOC_TEXT',
  },
  {
    target: '.wce-contract-toolbar-wrap .wce-toolbar, .wce-phone-bar',
    title: 'WORD_EDITOR_TOUR_TOOLBAR_TITLE',
    text: 'WORD_EDITOR_TOUR_TOOLBAR_TEXT',
  },
  {
    target: '[data-testid="toolbar-more"]',
    title: 'WORD_EDITOR_TOUR_MORE_TITLE',
    text: 'WORD_EDITOR_TOUR_MORE_TEXT',
  },
  {
    target: '[data-testid="contract-ocr"]',
    title: 'WORD_EDITOR_TOUR_OCR_TITLE',
    text: 'WORD_EDITOR_TOUR_OCR_TEXT',
  },
  {
    target: '.wce-contract-tabs',
    title: 'WORD_EDITOR_TOUR_PANELS_TITLE',
    text: 'WORD_EDITOR_TOUR_PANELS_TEXT',
  },
  {
    target: '[data-tour="sheet-theme"]',
    title: 'SHEET_THEME_TOUR_TITLE',
    text: 'SHEET_THEME_TOUR_TEXT',
  },
  {
    target: '[data-testid="contract-export"]',
    title: 'WORD_EDITOR_TOUR_DOWNLOAD_TITLE',
    text: 'WORD_EDITOR_TOUR_DOWNLOAD_TEXT',
  },
  {
    target: '.wce-contract-footer',
    title: 'WORD_EDITOR_TOUR_FOOTER_TITLE',
    text: 'WORD_EDITOR_TOUR_FOOTER_TEXT',
  },
  {
    target: '[data-testid="contract-help"], [data-testid="contract-phone-menu"]',
    title: 'WORD_EDITOR_TOUR_HELP_TITLE',
    text: 'WORD_EDITOR_TOUR_HELP_TEXT',
  },
];
