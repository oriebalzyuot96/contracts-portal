/**
 * pdf.js publishes one set of types. Its legacy build, which brings the language features that
 * older Safari, iOS and Firefox lack, has the same API, so it reuses those types.
 */
declare module 'pdfjs-dist/legacy/build/pdf.mjs' {
  export * from 'pdfjs-dist';
}

declare module 'pdfjs-dist/build/pdf.mjs' {
  export * from 'pdfjs-dist';
}

declare module 'pdfjs-dist/legacy/web/pdf_viewer.mjs' {
  export * from 'pdfjs-dist/web/pdf_viewer.mjs';
}

declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs';
