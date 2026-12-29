import { describe, expect, it } from "vitest";
import { friendlyMessage, isSecretDecryptError } from "./friendlyError";

describe("isSecretDecryptError", () => {
  it("recognizes a crypto/decrypt failure regardless of wrapping context", () => {
    expect(isSecretDecryptError("crypto error: decryption failed: data may be corrupt")).toBe(true);
    expect(isSecretDecryptError("site not found: abc-123")).toBe(false);
    expect(isSecretDecryptError("io error: permission denied")).toBe(false);
  });
});

describe("friendlyMessage", () => {
  it("maps Windows os-error codes regardless of the surrounding OS-localized text", () => {
    // The app ships in German; on a German Windows install the OS's own
    // error text (FormatMessage) comes back in German, not English - e.g.
    // "Der Prozess kann nicht auf die Datei zugreifen... (os error 32)".
    // Matching the numeric code (language-independent) is what makes a
    // locked-file error still get recognized there.
    expect(friendlyMessage("Der Prozess kann nicht auf die Datei zugreifen, da sie bereits verwendet wird. (os error 32)")).toBe(
      "The file is in use by another program. Close whatever has it open and try again.",
    );
    expect(friendlyMessage("io error: Zugriff verweigert. (os error 5)")).toBe(
      "Permission denied. You may not have access to this file or folder.",
    );
    expect(friendlyMessage("io error: some unrelated text (os error 206)")).toBe(
      "That path is too long for Windows to handle (over 260 characters). Try a shorter folder name or path.",
    );
    expect(friendlyMessage("io error: disk full (os error 112)")).toBe(
      "There isn't enough disk space to complete this.",
    );
  });

  it("maps POSIX errno codes too (useful off Windows)", () => {
    expect(friendlyMessage("io error: No space left on device (os error 28)")).toBe(
      "There isn't enough disk space to complete this.",
    );
  });

  it("falls back to English substring matching for the app's own messages", () => {
    expect(friendlyMessage("authentication failed: bad password")).toBe(
      "Login failed. Check the username and password (or key) and try again.",
    );
    expect(friendlyMessage("host key mismatch: expected X, got Y. This may indicate a man-in-the-middle attack.")).toBe(
      "The server's identity could not be verified. This could mean the server changed, or something is intercepting the connection.",
    );
    expect(friendlyMessage("No such file or directory")).toBe(
      "The file or folder no longer exists at that location.",
    );
    expect(friendlyMessage("A file or folder with that name already exists.")).toBe(
      "A file or folder with that name already exists.",
    );
  });

  it("passes already-plain-language messages through unchanged", () => {
    expect(friendlyMessage("Connection lost. Reconnecting...")).toBe("Connection lost. Reconnecting...");
  });

  it("has a generic fallback for anything unrecognized", () => {
    expect(friendlyMessage("some totally unknown gibberish error")).toBe("Something went wrong.");
  });
});
