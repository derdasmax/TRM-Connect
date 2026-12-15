/// <reference types="vite/client" />

/** Raw-text imports of the bilingual legal markdown files in `docs/legal/`
 *  (and anything else imported with the `?raw` suffix) - Vite inlines the
 *  file's contents as a plain string at build time. */
declare module "*?raw" {
  const content: string;
  export default content;
}
