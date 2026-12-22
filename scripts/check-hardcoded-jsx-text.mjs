#!/usr/bin/env node
// Best-effort guard against new hardcoded, non-translated text landing in
// JSX - not a full AST check (that needs a real compiler pass we don't have
// a budget for here), just a regex heuristic over each .tsx file's JSX text
// nodes. It is deliberately noisy-tolerant: a file already in `ALLOWLIST`
// below is skipped entirely rather than drowning real findings in existing,
// not-yet-translated debt (see the "i18n" entry in CHANGELOG.md) - as more
// components get translated, remove them from the allowlist so this starts
// guarding them too.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../src/components", import.meta.url).pathname;

// Components already fully translated (or with no end-user-visible text) -
// checked for real. Everything else under src/components is pre-existing
// debt tracked separately and not re-flagged here on every CI run.
const CHECKED = [
  "ui/InfoBar.tsx",
  "browser/DeleteConfirmDialog.tsx",
  "browser/FileList.tsx",
  "layout/Sidebar.tsx",
  "layout/TitleBar.tsx",
  "layout/TopBar.tsx",
  "layout/UpdateCountdownDialog.tsx",
  "quickaccess/QuickAccessBar.tsx",
  "settings/LegalSection.tsx",
  "settings/QuickAccessSection.tsx",
  "settings/SettingsModal.tsx",
  "settings/UpdatesSection.tsx",
  "sitemanager/SecretRecoveryModal.tsx",
];

// A JSX text node that's just punctuation/whitespace/numbers/icons-as-text
// ("×", "…", "-") never needs translating.
const TRANSLATABLE_TEXT = /[A-Za-zÀ-ÖØ-öø-ÿ]{3,}/;

// Product/brand names are never translated, so an exact-match text node here
// is never a real finding.
const BRAND_NAMES = new Set(["TRM-Connect"]);

function findJsxTextIssues(source, file) {
  const issues = [];
  // Matches a run of plain text directly between a tag's `>` and the very
  // next tag's opening `</` - i.e. an actual JSX text child, not a TS
  // generic's `>` (`useState<string | null>(...)`, which is never itself
  // immediately followed by `</`) or an attribute expression. No newline is
  // allowed in the run, since a real one-line JSX text child doesn't have
  // one; multi-line JSX text would false-negative here, which is the safer
  // direction for a heuristic (miss some real text rather than flag code).
  const textNodeRe = />([^<>{}\n]+)<\//g;
  let match;
  while ((match = textNodeRe.exec(source))) {
    const text = match[1].trim();
    if (!text || !TRANSLATABLE_TEXT.test(text) || BRAND_NAMES.has(text)) continue;
    const line = source.slice(0, match.index).split("\n").length;
    issues.push({ file, line, text });
  }
  return issues;
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith(".tsx")) out.push(full);
  }
  return out;
}

const allFiles = walk(ROOT);
let issueCount = 0;
for (const absPath of allFiles) {
  const relPath = absPath.slice(ROOT.length + 1);
  if (!CHECKED.includes(relPath)) continue;
  const source = readFileSync(absPath, "utf8");
  for (const issue of findJsxTextIssues(source, relPath)) {
    console.error(`${issue.file}:${issue.line}: hardcoded JSX text: "${issue.text}"`);
    issueCount++;
  }
}

if (issueCount > 0) {
  console.error(`\n${issueCount} hardcoded JSX text node(s) found in translated components.`);
  console.error("Wrap new user-visible text in t(\"...\") and add the key to both locale files.");
  process.exit(1);
}
console.log(`check-hardcoded-jsx-text: clean (${CHECKED.length} translated component(s) checked).`);
