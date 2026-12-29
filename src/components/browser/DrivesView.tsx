import { HardDrive } from "lucide-react";
import { PinIcon } from "../ui/PinIcon";
import { formatBytes } from "../../lib/format";
import type { DriveInfo } from "../../lib/types";

interface DrivesViewProps {
  drives: DriveInfo[];
  onSelect: (path: string) => void;
}

/** "This PC": every mounted drive as a card with a used-space bar, shown
 *  inside the Local pane in place of the normal file list when the "This
 *  PC" Quick Access pin is activated. Windows-only data (`list_drives`
 *  resolves to an empty list everywhere else), so there's a plain empty
 *  state rather than pretending drives exist where the concept doesn't. */
export function DrivesView({ drives, onSelect }: DrivesViewProps) {
  if (drives.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-zinc-500">
        <HardDrive size={28} className="opacity-50" />
        <p className="text-sm">No drives found.</p>
      </div>
    );
  }

  return (
    <div className="grid flex-1 content-start gap-2 overflow-y-auto p-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
      {drives.map((drive) => {
        const used = Math.max(0, drive.total_bytes - drive.free_bytes);
        const pct = drive.total_bytes > 0 ? Math.min(100, Math.round((used / drive.total_bytes) * 100)) : 0;
        return (
          <button
            key={drive.path}
            onClick={() => onSelect(drive.path)}
            className="flex flex-col gap-2 rounded-card bg-surface-2/60 p-3 text-left transition-colors duration-150 ease-out hover:bg-surface-3"
          >
            <div className="flex items-center gap-2">
              <PinIcon icon="drive" size={28} />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-zinc-100">{drive.name || "Local Disk"}</div>
                <div className="truncate text-[11px] text-zinc-500">{drive.path}</div>
              </div>
            </div>
            <div className="h-1.5 overflow-hidden rounded-pill bg-surface-3">
              <div className="h-full rounded-pill bg-accent-600" style={{ width: `${pct}%` }} />
            </div>
            <div className="text-[11px] text-zinc-500">
              {formatBytes(drive.free_bytes)} free of {formatBytes(drive.total_bytes)}
            </div>
          </button>
        );
      })}
    </div>
  );
}
