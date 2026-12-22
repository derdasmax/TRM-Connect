import { describe, expect, it, vi } from "vitest";
import { publishTransferCompleted, subscribeTransferCompletion } from "./transferRefreshBus";
import type { TransferTask } from "./types";

function task(overrides: Partial<TransferTask>): TransferTask {
  return {
    id: "t1",
    connection_id: "conn-1",
    direction: "upload",
    local_path: "/home/demo/report.pdf",
    remote_path: "/var/www/report.pdf",
    total_bytes: 100,
    transferred_bytes: 100,
    status: "completed",
    error: null,
    mode: "auto",
    started_at: null,
    updated_at: new Date().toISOString(),
    speed_limit_bps: 0,
    verify_checksum: false,
    checksum: null,
    ...overrides,
  };
}

describe("transferRefreshBus", () => {
  it("publishes the remote destination folder for an upload", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeTransferCompletion(listener);
    publishTransferCompleted(task({ direction: "upload", remote_path: "/var/www/report.pdf" }));
    expect(listener).toHaveBeenCalledWith({
      kind: "remote",
      connectionId: "conn-1",
      folder: "/var/www",
      name: "report.pdf",
    });
    unsubscribe();
  });

  it("publishes the local destination folder for a download, with no connection id", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeTransferCompletion(listener);
    publishTransferCompleted(task({ direction: "download", local_path: "/home/demo/Downloads/report.pdf" }));
    expect(listener).toHaveBeenCalledWith({
      kind: "local",
      connectionId: null,
      folder: "/home/demo/Downloads",
      name: "report.pdf",
    });
    unsubscribe();
  });

  it("notifies every subscriber - e.g. one per open tab/pane", () => {
    const a = vi.fn();
    const b = vi.fn();
    const unsubA = subscribeTransferCompletion(a);
    const unsubB = subscribeTransferCompletion(b);
    publishTransferCompleted(task({}));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    unsubA();
    unsubB();
  });

  it("stops notifying a listener once unsubscribed", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeTransferCompletion(listener);
    unsubscribe();
    publishTransferCompleted(task({}));
    expect(listener).not.toHaveBeenCalled();
  });

  it("handles a Windows-style local destination path", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeTransferCompletion(listener);
    publishTransferCompleted(task({ direction: "download", local_path: "C:\\Users\\demo\\Downloads\\report.pdf" }));
    expect(listener).toHaveBeenCalledWith({
      kind: "local",
      connectionId: null,
      folder: "C:\\Users\\demo\\Downloads",
      name: "report.pdf",
    });
    unsubscribe();
  });
});
