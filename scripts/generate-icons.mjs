#!/usr/bin/env node
// Regenerates every platform icon/app-asset from design/logo.svg - the one
// source of truth for the mark. Re-run this any time logo.svg changes
// instead of touching src-tauri/icons/* or public/favicon.svg by hand.
//
// Needs Playwright with a Chromium build, which this project does not keep
// as a normal dependency (it's unused by the app/build/CI and would bloat
// every `npm install` with a browser download). Before running:
//   npm install --no-save playwright && npx --no-install playwright install chromium
//
// Pipeline:
//   1. Rasterize logo.svg at 1024x1024 with Chromium (full SVG filter/mask/
//      gradient support - more reliable than feeding the SVG straight into
//      Tauri's own icon generator, which uses a lighter-weight renderer).
//   2. `tauri icon` turns that PNG into every platform icon Tauri needs
//      (icon.ico, icon.icns, the PNG set, the Windows Store Square*Logo
//      set) directly into src-tauri/icons.
//   3. Render the small-logo markup (same artwork, bigger T/R, no shadow -
//      see Logo.tsx's SMALL variant) to produce public/favicon.svg.
//   4. Compose and rasterize the NSIS installer's header/sidebar banners
//      (fixed 150x57 / 164x314 px, 24-bit BMP) from the same tile gradient
//      and logo mark.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LOGO_SVG = join(ROOT, "design/logo.svg");
const ICONS_DIR = join(ROOT, "src-tauri/icons");
const FAVICON_SVG = join(ROOT, "public/favicon.svg");

const scratch = mkdtempSync(join(tmpdir(), "trm-icons-"));

async function rasterize(svgMarkup, size, outPath, { transparent = true } = {}) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px">${svgMarkup}</body></html>`,
    );
    await page.waitForTimeout(50);
    await page.screenshot({ path: outPath, omitBackground: transparent });
  } finally {
    await browser.close();
  }
}

/** The small-size mark (16-32px): same path data as the full logo (never
 *  redrawn by hand - see `Logo.tsx`'s `SmallLogo`), just scaled up (1.0
 *  instead of .78) within the same tile, with the drop shadow dropped and
 *  a thin flat edge stroke instead of the full edge gradient - both read
 *  as noise at this size. Used for the favicon and must stay in sync with
 *  `Logo.tsx`'s `SmallLogo`. */
export function smallLogoSvg(size, idPrefix = "s") {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200">
<defs>
<linearGradient id="${idPrefix}tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#343C44"/><stop offset=".55" stop-color="#1A1F24"/><stop offset="1" stop-color="#0F1215"/></linearGradient>
<linearGradient id="${idPrefix}white" gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="160"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C9D2DA"/></linearGradient>
<linearGradient id="${idPrefix}accent" gradientUnits="userSpaceOnUse" x1="0" y1="70" x2="0" y2="160"><stop offset="0" stop-color="#9ACBFF"/><stop offset="1" stop-color="#2F7FE0"/></linearGradient>
<mask id="${idPrefix}cut" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><rect width="200" height="200" fill="#fff"/><path d="M88 40V170" stroke="#000" stroke-width="32"/></mask>
</defs>
<rect width="200" height="200" rx="46" fill="url(#${idPrefix}tile)"/>
<rect x="1" y="1" width="198" height="198" rx="45" fill="none" stroke="#FFFFFF" stroke-opacity=".16" stroke-width="2"/>
<g transform="translate(100 100) scale(1) translate(-96 -104)">
<g mask="url(#${idPrefix}cut)" fill="none" stroke="url(#${idPrefix}accent)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"><path d="M88 84H120a22 22 0 0 1 0 44H88"/><path d="M112 128L144 156"/></g>
<g fill="none" stroke="url(#${idPrefix}white)" stroke-width="20" stroke-linecap="round"><path d="M48 52H128"/><path d="M88 52V152"/></g>
</g>
</svg>`;
}

async function main() {
  const logoMarkup = readFileSync(LOGO_SVG, "utf8");

  console.log("1/4 Rasterizing logo.svg at 1024x1024...");
  const logo1024 = join(scratch, "logo-1024.png");
  await rasterize(logoMarkup, 1024, logo1024);

  console.log("2/4 Running `tauri icon` to generate all platform icons...");
  execFileSync("npx", ["tauri", "icon", logo1024, "-o", ICONS_DIR], { stdio: "inherit", cwd: ROOT });

  // This project only bundles for Windows (tauri.conf.json's bundle.targets
  // is ["nsis", "msi"]) - drop the iOS/Android/extra-size output `tauri
  // icon` always generates regardless of target, so it doesn't clutter the
  // icons directory with files nothing references.
  for (const extra of ["android", "ios", "64x64.png"]) {
    const path = join(ICONS_DIR, extra);
    if (existsSync(path)) rmSync(path, { recursive: true, force: true });
  }

  console.log("3/4 Rendering the small-logo favicon...");
  const faviconMarkup = smallLogoSvg(32, "fav");
  writeFileSync(FAVICON_SVG, faviconMarkup + "\n");

  console.log("4/4 Composing NSIS installer header/sidebar banners...");
  const headerHtml = `
    <div style="width:150px;height:57px;background:linear-gradient(180deg,#343C44,#1A1F24 55%,#0F1215);display:flex;align-items:center;padding-left:10px;box-sizing:border-box;font-family:Segoe UI,Arial,sans-serif;">
      <div style="width:34px;height:34px;flex-shrink:0;">${smallLogoSvg(34, "hdr")}</div>
      <div style="margin-left:9px;color:#fff;font-size:13px;font-weight:600;letter-spacing:.2px;">TRM-Connect</div>
    </div>`;
  const headerPng = join(scratch, "installer-header.png");
  await rasterizeRect(headerHtml, 150, 57, headerPng);
  execFileSync("convert", [headerPng, "-alpha", "off", "BMP3:" + join(ICONS_DIR, "installer-header.bmp")]);

  const sidebarHtml = `
    <div style="width:164px;height:314px;background:linear-gradient(180deg,#343C44,#1A1F24 55%,#0F1215);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;font-family:Segoe UI,Arial,sans-serif;">
      <div style="width:84px;height:84px;">${smallLogoSvg(84, "sbr")}</div>
      <div style="color:#fff;font-size:15px;font-weight:600;letter-spacing:.3px;">TRM-Connect</div>
    </div>`;
  const sidebarPng = join(scratch, "installer-sidebar.png");
  await rasterizeRect(sidebarHtml, 164, 314, sidebarPng);
  execFileSync("convert", [sidebarPng, "-alpha", "off", "BMP3:" + join(ICONS_DIR, "installer-sidebar.bmp")]);

  console.log("Done.");
}

async function rasterizeRect(html, width, height, outPath) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><body style="margin:0">${html}</body></html>`);
    await page.waitForTimeout(50);
    await page.screenshot({ path: outPath, clip: { x: 0, y: 0, width, height } });
  } finally {
    await browser.close();
  }
}

// Guarded so this module can be imported elsewhere (e.g. a design-check
// script reusing `smallLogoSvg`) without re-running the whole pipeline.
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
