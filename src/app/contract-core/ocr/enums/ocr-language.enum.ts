export enum OcrLanguage {
  Arabic = 'ar',
  English = 'en',
  Both = 'ar+en',
  /** Decided from the first lines of each page: Arabic and English when any Arabic is found, else English. */
  Auto = 'auto',
}
