/** A reusable shell command, run against the active connection's SSH
 *  terminal from the Command Palette or Settings -> Snippets. `{{path}}`
 *  is replaced with the remote pane's current directory (shell-quoted);
 *  any other `{{...}}` placeholder is left as-is, since this was built for
 *  one well-defined placeholder, not a general templating engine. */
export interface CommandSnippet {
  id: string;
  name: string;
  template: string;
}

function shellQuote(path: string): string {
  return `'${path.replace(/'/g, "'\\''")}'`;
}

export function renderSnippet(template: string, remotePath: string): string {
  return template.replaceAll("{{path}}", shellQuote(remotePath));
}

export function defaultCommandSnippets(): CommandSnippet[] {
  return [
    { id: "disk-usage", name: "Disk usage here", template: "du -sh {{path}}/* 2>/dev/null | sort -h" },
    { id: "large-files", name: "Find files over 100 MB", template: "find {{path}} -xdev -type f -size +100M -exec ls -lh {} \\;" },
    { id: "tail-log", name: "Tail newest log here", template: "tail -n 100 -f \"$(ls -t {{path}}/*.log 2>/dev/null | head -n1)\"" },
  ];
}
