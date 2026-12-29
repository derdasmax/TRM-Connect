import { describe, expect, it } from "vitest";
import { renderSnippet } from "./snippets";

describe("renderSnippet", () => {
  it("substitutes {{path}} with the shell-quoted remote path", () => {
    expect(renderSnippet("du -sh {{path}}/*", "/srv/www")).toBe("du -sh '/srv/www'/*");
  });

  it("quotes a path containing a single quote safely", () => {
    expect(renderSnippet("ls {{path}}", "/srv/it's-here")).toBe("ls '/srv/it'\\''s-here'");
  });

  it("replaces every occurrence of the placeholder", () => {
    expect(renderSnippet("cd {{path}} && ls {{path}}", "/tmp")).toBe("cd '/tmp' && ls '/tmp'");
  });

  it("leaves a template with no placeholder untouched", () => {
    expect(renderSnippet("uptime", "/tmp")).toBe("uptime");
  });
});
