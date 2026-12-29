/** A tiny, dependency-free Markdown-to-HTML renderer for release notes
 *  (Settings -> Updates). Release bodies are this app's own CHANGELOG.md
 *  content, authored by the release workflow, not arbitrary user input -
 *  but everything is still HTML-escaped before any markdown substitution
 *  runs, so a literal `<script>` in the source could never execute even
 *  if that ever changed. Supports exactly what CHANGELOG.md actually
 *  uses: headings, bullet lists, bold, inline code, links and `---`
 *  dividers - not a general-purpose Markdown parser. */

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderInline(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

export function renderMarkdownToHtml(markdown: string): string {
  const lines = escapeHtml(markdown).split("\n");
  const html: string[] = [];
  let inList = false;

  function closeList() {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  }

  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^[-*]\s+(.*)$/.exec(line);

    if (heading) {
      closeList();
      const level = heading[1].length + 2; // keep below the page's own h1/h2
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
    } else if (bullet) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${renderInline(bullet[1])}</li>`);
    } else if (line.trim() === "---") {
      closeList();
      html.push("<hr/>");
    } else if (line.trim() === "") {
      closeList();
    } else {
      closeList();
      html.push(`<p>${renderInline(line)}</p>`);
    }
  }
  closeList();
  return html.join("\n");
}
