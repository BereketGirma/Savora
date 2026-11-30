import { CSV_LIMITS, type ParsedCsv, parseCsv } from '@savora/finance-import';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

export type PickResult =
  | { status: 'canceled' }
  | { status: 'error'; message: string }
  | { status: 'ok'; fileName: string; csv: ParsedCsv };

const CSV_TYPES = [
  'text/csv',
  'text/comma-separated-values',
  'application/csv',
  'text/plain',
  'text/tab-separated-values',
  'application/vnd.ms-excel',
];

/**
 * Lets the user pick a CSV file, reads it, and parses it. The picker's cached copy is deleted
 * right after reading so no plaintext export lingers in the app's cache directory.
 */
export async function pickAndParseCsv(): Promise<PickResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: CSV_TYPES,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return { status: 'canceled' };
  const asset = result.assets[0];
  if (!asset) return { status: 'canceled' };

  const file = new File(asset.uri);
  try {
    if ((asset.size ?? file.size) > CSV_LIMITS.maxBytes) {
      return {
        status: 'error',
        message: 'This file is larger than 5 MB. Export a shorter date range.',
      };
    }
    const text = await file.text();
    const parsed = parseCsv(text);
    if (!parsed.ok) return { status: 'error', message: parsed.error };
    return { status: 'ok', fileName: asset.name, csv: parsed.value };
  } catch {
    return {
      status: 'error',
      message: 'The file could not be read. Make sure it is a text CSV file.',
    };
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // Best effort: the OS clears the cache directory eventually.
    }
  }
}
