import { describe, expect, it } from 'vitest';
import { backupFileName, fileUriToPath, pathToFileUri } from './backup-files';

describe('backupFileName', () => {
  it('uses the local date', () => {
    expect(backupFileName(new Date(2026, 0, 5, 23, 59))).toBe('savora-backup-2026-01-05.savora');
    expect(backupFileName(new Date(2026, 11, 31, 0, 1))).toBe('savora-backup-2026-12-31.savora');
  });
});

describe('file URI conversion', () => {
  it('round-trips paths with spaces and unicode', () => {
    const path = '/var/mobile/Containers/Data/Application/ABC/Library/Caches/My Backups/é.savora';
    const uri = pathToFileUri(path);
    expect(uri).toBe(
      'file:///var/mobile/Containers/Data/Application/ABC/Library/Caches/My%20Backups/%C3%A9.savora',
    );
    expect(fileUriToPath(uri)).toBe(path);
  });

  it('rejects non-local or malformed URIs', () => {
    expect(fileUriToPath('content://com.android.providers/document/1')).toBeNull();
    expect(fileUriToPath('https://example.com/x.savora')).toBeNull();
    expect(fileUriToPath('file://relative/path')).toBeNull();
    expect(fileUriToPath('file:///bad%E0%A4%A')).toBeNull();
  });
});
