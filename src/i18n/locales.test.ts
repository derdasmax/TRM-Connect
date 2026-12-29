import { describe, expect, it } from "vitest";
import en from "./locales/en.json";
import de from "./locales/de.json";

/** Recursively collects every leaf key path (e.g. "settings.appearance.theme")
 *  so the two locale files can be compared key-for-key regardless of nesting. */
function leafPaths(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null) return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([key, value]) =>
    leafPaths(value, prefix ? `${prefix}.${key}` : key),
  );
}

describe("locale files", () => {
  it("en.json and de.json have exactly the same keys", () => {
    const enKeys = new Set(leafPaths(en));
    const deKeys = new Set(leafPaths(de));

    const missingInDe = [...enKeys].filter((k) => !deKeys.has(k)).sort();
    const missingInEn = [...deKeys].filter((k) => !enKeys.has(k)).sort();

    expect(missingInDe, "keys present in en.json but missing from de.json").toEqual([]);
    expect(missingInEn, "keys present in de.json but missing from en.json").toEqual([]);
  });

  it("has no empty translation values in either locale", () => {
    const emptyIn = (obj: unknown, prefix = ""): string[] =>
      typeof obj !== "object" || obj === null
        ? typeof obj === "string" && obj.trim() === ""
          ? [prefix]
          : []
        : Object.entries(obj as Record<string, unknown>).flatMap(([key, value]) =>
            emptyIn(value, prefix ? `${prefix}.${key}` : key),
          );

    expect(emptyIn(en)).toEqual([]);
    expect(emptyIn(de)).toEqual([]);
  });
});
