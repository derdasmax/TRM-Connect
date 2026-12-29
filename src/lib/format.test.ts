import { describe, expect, it } from "vitest";
import { formatBytes, formatEta, formatSpeed, joinPath, parentPath, permissionsToOctal, permissionsToString } from "./format";

describe("formatBytes", () => {
  it("formats zero and negative/invalid input", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-1)).toBe("—");
    expect(formatBytes(NaN)).toBe("—");
  });

  it("picks the right unit and rounds sensibly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10 MB");
    expect(formatBytes(1024 * 1024 * 1024 * 5)).toBe("5.0 GB");
  });
});

describe("formatSpeed", () => {
  it("shows an em dash for zero/negative/invalid speed", () => {
    expect(formatSpeed(0)).toBe("—");
    expect(formatSpeed(-5)).toBe("—");
  });

  it("appends /s to a formatted byte rate", () => {
    expect(formatSpeed(1024)).toBe("1.0 KB/s");
  });
});

describe("formatEta", () => {
  it("handles null/invalid", () => {
    expect(formatEta(null)).toBe("—");
    expect(formatEta(Infinity)).toBe("—");
  });

  it("formats seconds, minutes and hours", () => {
    expect(formatEta(45)).toBe("45s");
    expect(formatEta(90)).toBe("1m 30s");
    expect(formatEta(3661)).toBe("1h 1m");
  });
});

describe("permissionsToString", () => {
  it("returns empty string for null", () => {
    expect(permissionsToString(null)).toBe("");
  });

  it("renders rwx triplets for owner/group/other", () => {
    expect(permissionsToString(0o755)).toBe("rwxr-xr-x");
    expect(permissionsToString(0o644)).toBe("rw-r--r--");
    expect(permissionsToString(0o000)).toBe("---------");
  });
});

describe("permissionsToOctal", () => {
  it("returns empty string for null, zero-pads otherwise", () => {
    expect(permissionsToOctal(null)).toBe("");
    expect(permissionsToOctal(0o644)).toBe("644");
    expect(permissionsToOctal(0o7)).toBe("007");
  });
});

describe("joinPath", () => {
  it("joins with the given separator, avoiding a double separator", () => {
    expect(joinPath("/home/user", "docs", "/")).toBe("/home/user/docs");
    expect(joinPath("/home/user/", "docs", "/")).toBe("/home/user/docs");
    expect(joinPath("C:\\Users\\me", "Desktop", "\\")).toBe("C:\\Users\\me\\Desktop");
  });

  it("returns the bare name when the base is empty", () => {
    expect(joinPath("", "file.txt")).toBe("file.txt");
  });

  it("handles names with spaces and umlauts (German filenames)", () => {
    expect(joinPath("/home/user", "Prüfungsübersicht äöü.txt", "/")).toBe(
      "/home/user/Prüfungsübersicht äöü.txt",
    );
  });
});

describe("parentPath", () => {
  it("walks up one level", () => {
    expect(parentPath("/home/user/docs", "/")).toBe("/home/user");
    expect(parentPath("C:\\Users\\me\\Desktop", "\\")).toBe("C:\\Users\\me");
  });

  it("stops at the root instead of going above it", () => {
    expect(parentPath("/home", "/")).toBe("/");
    expect(parentPath("/", "/")).toBe("/");
  });

  it("treats a trailing separator the same as without one", () => {
    expect(parentPath("/home/user/docs/", "/")).toBe("/home/user");
  });
});
