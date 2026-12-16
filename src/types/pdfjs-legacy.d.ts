/**
 * `pdfjs-dist` ships types for its modern build only; the legacy build is the
 * same API with bundled polyfills, so re-export the main types for it.
 */
declare module 'pdfjs-dist/legacy/build/pdf.mjs' {
  export * from 'pdfjs-dist'
}
