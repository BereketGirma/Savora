import {
  type CsvColumnMapping,
  CsvColumnMappingSchema,
  type SavedImportMapping,
  SavedImportMappingSchema,
} from '@savora/finance-models';
import type { DbDeps, SqlDriver } from '../driver';
import { parseOrThrow } from '../errors';

interface ImportMappingRow {
  id: string;
  name: string;
  header_signature: string;
  mapping_json: string;
  created_at: string;
  updated_at: string;
}

function toSavedMapping(row: ImportMappingRow): SavedImportMapping | null {
  // Stored JSON is re-validated: an outdated or corrupted mapping is ignored, never trusted.
  const parsed = SavedImportMappingSchema.safeParse({
    id: row.id,
    name: row.name,
    headerSignature: row.header_signature,
    mapping: safeJson(row.mapping_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
  return parsed.success ? parsed.data : null;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function createImportMappingRepository(db: SqlDriver, deps: DbDeps) {
  return {
    async findBySignature(headerSignature: string): Promise<SavedImportMapping | null> {
      const row = await db.first<ImportMappingRow>(
        'SELECT * FROM import_mappings WHERE header_signature = ?',
        [headerSignature],
      );
      return row ? toSavedMapping(row) : null;
    },

    /** Saves or replaces the mapping remembered for this header layout. */
    async save(name: string, headerSignature: string, mapping: CsvColumnMapping): Promise<void> {
      const validMapping = parseOrThrow(() => CsvColumnMappingSchema.parse(mapping));
      const now = deps.now();
      await db.run(
        `INSERT INTO import_mappings (id, name, header_signature, mapping_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (header_signature)
         DO UPDATE SET name = excluded.name, mapping_json = excluded.mapping_json,
                       updated_at = excluded.updated_at`,
        [deps.generateId(), name, headerSignature, JSON.stringify(validMapping), now, now],
      );
    },
  };
}

export type ImportMappingRepository = ReturnType<typeof createImportMappingRepository>;
