/** Backup file naming and path conversion. Pure so it can be unit-tested. */

export const BACKUP_EXTENSION = '.savora';

/** `savora-backup-2026-12-03.savora`, using the device's local date. */
export function backupFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `savora-backup-${day}${BACKUP_EXTENSION}`;
}

/**
 * Converts a `file://` URI (from the file system or document picker) to the plain path SQLite's
 * ATTACH expects. Returns null for anything that is not a local file URI.
 */
export function fileUriToPath(uri: string): string | null {
  const match = /^file:\/\/(\/.*)$/.exec(uri);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return null;
  }
}

/** Converts an absolute path to a `file://` URI, escaping characters such as spaces. */
export function pathToFileUri(path: string): string {
  return `file://${path.split('/').map(encodeURIComponent).join('/')}`;
}
