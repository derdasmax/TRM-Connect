#!/usr/bin/env node
// Pulls the current version's section(s) out of CHANGELOG.md for the
// release workflow's `releaseBody` - so a GitHub Release (and therefore
// latest.json, and therefore the "What's new" the app shows under
// Settings > Updates) always matches what CHANGELOG.md says, instead of
// a generic "see the commit history" placeholder.
//
// CHANGELOG.md is bilingual: one English "## [X.Y.Z] - date" section,
// then later a German one under the same heading text. Both are
// extracted and joined, so the release notes carry both languages.
//
// Usage: node scripts/extract-changelog.mjs [version]
// With no argument, reads the version from src-tauri/tauri.conf.json.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, "..");

function readVersion() {
  const arg = process.argv[2];
  if (arg) return arg;
  const conf = JSON.parse(readFileSync(join(repoRoot, "src-tauri/tauri.conf.json"), "utf8"));
  return conf.version;
}

function extractSections(changelog, version) {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const headingRe = new RegExp(`^## \\[${escaped}\\].*$`, "m");
  const lines = changelog.split("\n");

  const sections = [];
  for (let i = 0; i < lines.length; i++) {
    if (!headingRe.test(lines[i])) continue;
    const start = i;
    let end = lines.length;
    for (let j = i + 1; j < lines.length; j++) {
      if (/^## \[/.test(lines[j]) || lines[j].trim() === "---") {
        end = j;
        break;
      }
    }
    sections.push(lines.slice(start, end).join("\n").trim());
    i = end - 1;
  }
  return sections;
}

const version = readVersion();
const changelog = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
let sections = extractSections(changelog, version);

if (sections.length === 0) {
  // No matching version heading yet (e.g. this version hasn't been added
  // to CHANGELOG.md) - fall back to "Unreleased" rather than fail the
  // release, since missing changelog prose shouldn't block a build.
  sections = extractSections(changelog, "Unreleased");
}

const body =
  sections.length > 0
    ? sections.join("\n\n---\n\n")
    : `See the commit history for what changed in v${version}.`;

process.stdout.write(body + "\n");
