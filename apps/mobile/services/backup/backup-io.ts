import { BackupError, type BackupInfo } from '@savora/finance-db';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { BACKUP_EXTENSION, backupFileName, fileUriToPath } from './backup-files';

/** Generous ceiling: years of transactions fit in a few megabytes. */
const MAX_BACKUP_BYTES = 200 * 1024 * 1024;

function deleteQuietly(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // Best effort: the file is encrypted, and the OS clears the cache directory eventually.
  }
}

/** Removes backup files left in the cache by an earlier export that was interrupted. */
function purgeCachedBackups(): void {
  try {
    for (const entry of Paths.cache.list()) {
      if (entry instanceof File && entry.name.endsWith(BACKUP_EXTENSION)) deleteQuietly(entry);
    }
  } catch {
    // Listing the cache is best effort.
  }
}

/**
 * Writes a backup into the cache directory (which device backups skip) with `write`, opens the
 * share sheet so the user can save or send it, and deletes the local copy when the sheet
 * closes. The OS does not report whether the user actually saved the file.
 */
export async function createAndShareBackup(
  write: (filePath: string) => Promise<BackupInfo>,
): Promise<BackupInfo> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new BackupError('failed', 'Sharing files is not available on this device.');
  }
  purgeCachedBackups();
  const file = new File(Paths.cache, backupFileName(new Date()));
  const path = fileUriToPath(file.uri);
  if (!path) throw new BackupError('failed', 'The backup could not be written.');
  try {
    const info = await write(path);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/octet-stream',
      dialogTitle: 'Save your Savora backup',
    });
    return info;
  } finally {
    deleteQuietly(file);
  }
}

export type PickedBackup =
  | { status: 'canceled' }
  | { status: 'error'; message: string }
  | { status: 'ok'; name: string; path: string; discard: () => void };

/**
 * Lets the user choose a backup file. The picker copies it into the cache; call `discard` when
 * done so the copy does not linger.
 */
export async function pickBackupFile(): Promise<PickedBackup> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled) return { status: 'canceled' };
  const asset = result.assets[0];
  if (!asset) return { status: 'canceled' };

  const file = new File(asset.uri);
  const discard = () => deleteQuietly(file);
  const path = fileUriToPath(asset.uri);
  if (!path) {
    discard();
    return { status: 'error', message: 'This file could not be opened.' };
  }
  if ((asset.size ?? file.size) > MAX_BACKUP_BYTES) {
    discard();
    return { status: 'error', message: 'This file is too large to be a Savora backup.' };
  }
  return { status: 'ok', name: asset.name, path, discard };
}
