#!/usr/bin/env node
// Builds update-v2.json (or update-v2-beta.json) for the "seamless
// switch" updater (src-tauri/src/updater_v2/manifest.rs's UpdateManifestV2).
// This is published and signed separately from tauri-plugin-updater's own
// latest.json - see updater_v2/mod.rs for why both still exist.
//
// Usage:
//   node scripts/build-update-v2-manifest.mjs \
//     --channel stable|beta \
//     --url <https download URL of the raw signed exe> \
//     --file <path to that exe, to hash/size it> \
//     --out <output path for the manifest JSON>
//
// The manifest this writes still needs a detached minisign signature next
// to it (update-v2.json.sig) - the release workflow does that with
// `tauri signer sign`, the same private key already used for latest.json.

import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, "..");

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1 || !process.argv[i + 1]) throw new Error(`missing --${name}`);
  return process.argv[i + 1];
}

const channel = arg("channel");
if (channel !== "stable" && channel !== "beta") throw new Error(`--channel must be "stable" or "beta", got "${channel}"`);
const url = arg("url");
const filePath = arg("file");
const outPath = arg("out");

const conf = JSON.parse(readFileSync(join(repoRoot, "src-tauri/tauri.conf.json"), "utf8"));
const version = conf.version;

function extractSections(changelog, forVersion) {
  const escaped = forVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

const changelog = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
let sections = extractSections(changelog, version);
if (sections.length === 0) sections = extractSections(changelog, "Unreleased");
// CHANGELOG.md's own convention: English section, then a German one under
// the same heading - same split extract-changelog.mjs relies on.
const notesEn = sections[0] ?? `See the commit history for what changed in v${version}.`;
const notesDe = sections[1] ?? notesEn;

const fileBytes = readFileSync(filePath);
const sha256 = createHash("sha256").update(fileBytes).digest("hex");
const size = statSync(filePath).size;

const manifest = {
  version,
  channel,
  pub_date: new Date().toISOString(),
  notes_en: notesEn,
  notes_de: notesDe,
  packages: [{ kind: "full", url, size, sha256 }],
};

writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n");
process.stdout.write(`Wrote ${outPath} (version ${version}, channel ${channel}, ${size} bytes, sha256 ${sha256})\n`);
