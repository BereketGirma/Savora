# 0010: Encrypted backup and restore with sqlcipher_export

- **Status:** Accepted (2026-12-03)

## Context

All data lives only on the device, encrypted with a key that never leaves secure storage
(`WHEN_UNLOCKED_THIS_DEVICE_ONLY`). Losing or replacing the phone, or deleting the app, therefore
loses everything. Savora needs a backup the user controls, with no cloud service, and the project
forbids custom cryptography.

## Decision

- **Format**: a backup is a complete SQLCipher database (`.savora` file) written with SQLCipher's
  own `sqlcipher_export()` into a new file `ATTACH`ed with a **user passphrase**. SQLCipher 4
  derives the file key with PBKDF2-HMAC-SHA512 and a random per-file salt, encrypts pages with
  AES-256, and authenticates each page with HMAC-SHA512. Savora implements no cryptography.
- **Header marks**: `application_id = 0x53415652` ("SAVR") identifies a Savora backup;
  `user_version` records its schema version (`sqlcipher_export` copies neither).
- **Passphrase**: at least 12 characters, entered twice. Passed to SQLite only as a bound
  parameter. Never stored. A forgotten passphrase cannot be recovered, and the UI says so.
- **Export**: written to the cache directory (excluded from device backups), handed to the share
  sheet (`expo-sharing`), and deleted when the sheet closes.
- **Restore is two-step**: (1) attach the backup with the passphrase, check the application id,
  schema version (not newer than the app), `quick_check`, and core tables, then
  `sqlcipher_export` it into a staging file keyed with the **device key**. Live data is only
  read. (2) After the user confirms the counts shown, close the database, move it aside, move the
  staging file into place, and open it (running migrations for older backups). The old file is
  deleted only after the restored one opens; on failure it is put back. On launch, an
  interrupted swap is repaired and any unconfirmed staging file deleted.
- **Bank connections**: backups contain no access tokens. After a restore, connections whose
  token is not on the device are marked as needing reconnection, and tokens for connections the
  restore replaced are deleted (not revoked; the screen tells the user to disconnect first).
- **Verification**: `finance-db/src/backup.test.ts` covers the flow and every rejection on
  `node:sqlite` (which ignores `KEY`, with `sqlcipher_export` emulated). Encryption is checked
  against the SQLCipher build the app ships by `scripts/sqlcipher-backup-check/run.sh`, which
  compiles expo-sqlite's vendored amalgamation and runs the same SQL.

## Consequences

- Restore replaces everything; there is no merge. This keeps restore simple and predictable.
- Backups are only as strong as the passphrase. The minimum length plus SQLCipher's slow key
  derivation is a reasonable floor for a personal app.
- The file is a standard SQLCipher 4 database, so it stays readable with stock SQLCipher tools
  given the passphrase, independent of Savora.
- Backup is manual. Scheduled or automatic backups would need a destination, which is a later
  decision.
