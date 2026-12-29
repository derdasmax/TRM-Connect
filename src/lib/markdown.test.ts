import { describe, expect, it } from "vitest";
import { renderMarkdownToHtml } from "./markdown";

describe("renderMarkdownToHtml", () => {
  it("renders headings at a level below the page's own, and bullet lists", () => {
    const html = renderMarkdownToHtml("## [1.0.0] - 2026-12-01\n\n### Added\n- First thing\n- Second thing\n");
    expect(html).toContain("<h4>[1.0.0] - 2026-12-01</h4>");
    expect(html).toContain("<h5>Added</h5>");
    expect(html).toContain("<ul>");
    expect(html).toContain("<li>First thing</li>");
    expect(html).toContain("<li>Second thing</li>");
    expect(html).toContain("</ul>");
  });

  it("renders bold, inline code and links", () => {
    const html = renderMarkdownToHtml("See **this** `code` and [the docs](https://example.com).");
    expect(html).toContain("<strong>this</strong>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">the docs</a>');
  });

  it("escapes raw HTML before applying any markdown substitution", () => {
    const html = renderMarkdownToHtml("<script>alert(1)</script>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("turns a '---' line into a divider and closes an open list first", () => {
    const html = renderMarkdownToHtml("- one\n\n---\n\nAfter.");
    expect(html.indexOf("</ul>")).toBeLessThan(html.indexOf("<hr/>"));
    expect(html).toContain("<p>After.</p>");
  });
});
