/** Windows Win32 error codes that show up as `(os error N)` in a Rust
 *  `io::Error`'s `Display` output. Matching on the number (rather than the
 *  OS's own error text) is what makes this work on a German Windows install
 *  too - `FormatMessage` renders that text in the OS language, so an
 *  English substring match would silently fail there even though this app
 *  itself ships in German. The target platform is Windows, so these take
 *  priority over the English-text fallbacks below. */
const WINDOWS_ERROR_CODES: Record<number, string> = {
  5: "Permission denied. You may not have access to this file or folder.",
  32: "The file is in use by another program. Close whatever has it open and try again.",
  33: "The file is locked by another program right now. Try again in a moment.",
  80: "A file or folder with that name already exists.",
  183: "A file or folder with that name already exists.",
  2: "The file or folder no longer exists at that location.",
  3: "The file or folder no longer exists at that location.",
  112: "There isn't enough disk space to complete this.",
  206: "That path is too long for Windows to handle (over 260 characters). Try a shorter folder name or path.",
};

/** The same, for the handful of POSIX errno values relevant on macOS/Linux
 *  (useful when developing/testing off Windows) - numerically distinct from
 *  the Win32 codes above, so both tables can be tried without ambiguity. */
const POSIX_ERRNO_CODES: Record<number, string> = {
  13: "Permission denied. You may not have access to this file or folder.",
  16: "The file is in use by another program. Close whatever has it open and try again.",
  28: "There isn't enough disk space to complete this.",
  36: "That path is too long for the filesystem to handle. Try a shorter folder name or path.",
  17: "A file or folder with that name already exists.",
};

/** True when a raw error string means a saved secret (site password or key
 *  passphrase) couldn't be decrypted - distinct from other failures because
 *  it's recoverable: the caller can prompt for the secret again and
 *  reconnect, instead of treating it as a dead end. Shared with
 *  `friendlyMessage` below so both use the same detection. */
export function isSecretDecryptError(raw: string): boolean {
  const s = raw.toLowerCase();
  return s.includes("decryption failed") || s.includes("crypto error");
}

/** Maps a raw (often technical) error string to a short, plain-language
 *  message. The raw string is always kept alongside it so the user can
 *  still see the full detail on demand - this never discards information,
 *  it just leads with something a non-technical user can act on. */
export function friendlyMessage(raw: string): string {
  const codeMatch = raw.match(/\(os error (\d+)\)/i);
  if (codeMatch) {
    const code = Number(codeMatch[1]);
    const mapped = WINDOWS_ERROR_CODES[code] ?? POSIX_ERRNO_CODES[code];
    if (mapped) return mapped;
  }

  const s = raw.toLowerCase();
  if (s.includes("authentication failed") || s.includes("rejected the supplied credentials")) {
    return "Login failed. Check the username and password (or key) and try again.";
  }
  if (s.includes("host key verification failed") || s.includes("man-in-the-middle")) {
    return "The server's identity could not be verified. This could mean the server changed, or something is intercepting the connection.";
  }
  if (s.includes("connection timed out") || s.includes("timed out")) {
    return "The connection timed out. The server may be unreachable, or a firewall may be blocking it.";
  }
  if (s.includes("connection refused")) {
    return "The server refused the connection. Check the host and port.";
  }
  if (s.includes("no route to host") || s.includes("network is unreachable")) {
    return "The server could not be reached. Check your network connection and the server address.";
  }
  if (s.includes("no such file or directory") || s.includes("not found")) {
    return "The file or folder no longer exists at that location.";
  }
  if (s.includes("being used by another process") || s.includes("sharing violation") || s.includes("resource busy")) {
    return "The file is in use by another program. Close whatever has it open and try again.";
  }
  if (s.includes("permission denied") || s.includes("access is denied")) {
    return "Permission denied. You may not have access to this file or folder.";
  }
  if (s.includes("already exists")) {
    return "A file or folder with that name already exists.";
  }
  if (s.includes("disk") && (s.includes("full") || s.includes("space"))) {
    return "There isn't enough disk space to complete this.";
  }
  if (s.includes("too long") && (s.includes("path") || s.includes("filename") || s.includes("name"))) {
    return "That path is too long (Windows has a roughly 260-character limit). Try a shorter folder name or path.";
  }
  if (s.includes("not supported by this protocol")) {
    return "This action isn't supported by the current protocol.";
  }
  if (s.includes("too large to preview") || s.startsWith("connection lost.")) {
    return raw; // already plain language
  }
  if (isSecretDecryptError(raw)) {
    return "The saved password couldn't be decrypted - it may have been saved on a different machine or the system keychain was reset. Re-enter and save the password to fix this.";
  }
  return "Something went wrong.";
}
