/// <reference types="vite/client" />

/** Injected by vite.config.ts's `define` - short git commit hash and the
 *  build timestamp, shown in Settings -> About. */
declare const __COMMIT_HASH__: string;
declare const __BUILD_DATE__: string;

/** Raw-text imports of the bilingual legal markdown files in `docs/legal/`
 *  (and anything else imported with the `?raw` suffix) - Vite inlines the
 *  file's contents as a plain string at build time. */
declare module "*?raw" {
  const content: string;
  export default content;
}
