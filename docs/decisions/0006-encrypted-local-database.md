# 0006: Encrypted local database with SQLCipher

- **Status:** Accepted (2026-11-30)

## Context

Financial records must be encrypted at rest. `expo-sqlite` can link SQLCipher (config plugin
option `useSQLCipher`). But if the binary lacks SQLCipher (Expo Go, or a stale native build),
`PRAGMA key` is **silently ignored** and data would be written in plaintext.

## Decision

- Use `expo-sqlite` with `["expo-sqlite", { "useSQLCipher": true }]`. This requires a development
  or production build; Expo Go is not supported for real data.
- On first launch, generate a 256-bit key with `expo-crypto`'s `getRandomBytesAsync`. The sync
  variant may fall back to `Math.random` in development, so it is not used. Store the key as hex
  in `expo-secure-store` with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`: Keychain/Keystore-backed and
  never migrated to another device.
- Open sequence: `PRAGMA cipher_version` must return a version, otherwise refuse to open
  (**fail closed**). Then `PRAGMA key = "x'<hex>'"` (raw key, so there is no passphrase
  derivation), verify with a read of `sqlite_master`, enable foreign keys and WAL, and run
  migrations.
- If secure storage cannot be read, the app errors instead of generating a new key, so a
  transient keychain failure never orphans the database. If the key is missing and the database
  can't be decrypted, the user can explicitly erase and start over.
- All access is serialized on the single keyed connection.
  `withExclusiveTransactionAsync` opens a second connection that would not carry the key, so
  transactions use `BEGIN IMMEDIATE`/`COMMIT` inside a JS queue.
- Android Auto Backup is disabled (`android.allowBackup: false`), so even the encrypted file is
  not uploaded to Google backups.
- "Delete all local data" closes the connection, deletes the database file, and deletes the key.

## Consequences

- Expo Go shows an explanatory screen instead of storing data.
- Losing the key (for example after a device restore, since the key is device-only) makes the
  data unrecoverable by design. Export and backup features must be designed explicitly later.
- iOS device backups include the encrypted database file but not a usable key on another device.
