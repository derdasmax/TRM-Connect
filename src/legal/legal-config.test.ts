import { describe, expect, it } from "vitest";
import { fillLegalTemplate, legalConfig, legalConfigIsFilledIn } from "./legal-config";

describe("fillLegalTemplate", () => {
  it("substitutes every known token with its legalConfig value", () => {
    expect(fillLegalTemplate("{{NAME}} - {{EMAIL}} - {{LAND}} - {{REPO_URL}}")).toBe(
      `${legalConfig.name} - ${legalConfig.email} - ${legalConfig.country} - ${legalConfig.repositoryUrl}`,
    );
  });

  it("leaves unrelated text untouched", () => {
    expect(fillLegalTemplate("no placeholders here")).toBe("no placeholders here");
  });
});

describe("legalConfigIsFilledIn", () => {
  it("is false while legal-config.ts still ships with placeholders", () => {
    // Documents the expected pre-release state - must be revisited (and this
    // test updated) once the real values are filled in.
    expect(legalConfigIsFilledIn()).toBe(false);
  });
});
