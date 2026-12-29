import { Plus, TerminalSquare, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, IconButton } from "../ui/Button";
import { FieldRow, Input } from "../ui/Field";
import { useSettingsStore } from "../../store/useSettingsStore";
import type { CommandSnippet } from "../../lib/snippets";

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 font-display text-base font-semibold text-zinc-100">{children}</h3>;
}

function SnippetRow({ snippet }: { snippet: CommandSnippet }) {
  const { updateCommandSnippet, removeCommandSnippet } = useSettingsStore();
  return (
    <div className="flex flex-col gap-2 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
      <div className="flex items-center gap-2">
        <TerminalSquare size={14} className="shrink-0 text-zinc-500" />
        <Input
          value={snippet.name}
          onChange={(e) => updateCommandSnippet(snippet.id, { name: e.target.value })}
          className="min-w-0 flex-1"
        />
        <IconButton title="Delete snippet" onClick={() => removeCommandSnippet(snippet.id)}>
          <Trash2 size={14} />
        </IconButton>
      </div>
      <Input
        value={snippet.template}
        onChange={(e) => updateCommandSnippet(snippet.id, { template: e.target.value })}
        className="font-mono text-[12px]"
      />
    </div>
  );
}

export function SnippetsSection() {
  const commandSnippets = useSettingsStore((s) => s.commandSnippets);
  const addCommandSnippet = useSettingsStore((s) => s.addCommandSnippet);
  const [draftName, setDraftName] = useState("");

  function addSnippet() {
    const name = draftName.trim() || "New snippet";
    addCommandSnippet({ id: crypto.randomUUID(), name, template: "" });
    setDraftName("");
  }

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading>Command snippets</SectionHeading>
      <p className="text-[12px] text-zinc-500">
        Reusable shell commands for the Command Palette, run against the active connection's SSH terminal (opening
        it if needed). Use <code className="rounded-control bg-surface-3 px-1 py-0.5">{"{{path}}"}</code> anywhere in
        a command to insert the remote pane's current directory.
      </p>

      {commandSnippets.map((snippet) => (
        <SnippetRow key={snippet.id} snippet={snippet} />
      ))}

      <FieldRow label="Add a snippet">
        <div className="flex gap-2">
          <Input
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="Name"
            onKeyDown={(e) => e.key === "Enter" && addSnippet()}
            className="min-w-0 flex-1"
          />
          <Button variant="secondary" onClick={addSnippet}>
            <Plus size={14} /> Add
          </Button>
        </div>
      </FieldRow>
    </div>
  );
}
