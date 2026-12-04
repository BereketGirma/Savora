# Privacy model

Savora handles highly sensitive data. Every feature must fit this model. Any change that sends
data off the device must update this document **before** it ships.

## Current state (Phase 4)

| Question                                       | Answer                                                                                                                                                                                                               |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What financial data is stored?                 | Accounts, transactions, categories, goals, saved plans, recurring-payment decisions, bank connection records (no tokens), and saved CSV formats, in a local SQLite database on the device.                           |
| Is it encrypted?                               | **Yes.** SQLCipher with a random 256-bit key. See "Encryption" below for how this was verified.                                                                                                                      |
| Where is the key?                              | `expo-secure-store` (iOS Keychain / Android Keystore-backed), `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. It is never written to logs, files, or the database.                                                                 |
| What leaves the device?                        | **Nothing**, unless you connect a bank. Then only what is listed under "Bank connections" below goes to your own connector. CSV files are read locally, and the picker's cached copy is deleted right after reading. |
| Backups                                        | Android Auto Backup is disabled for the app. iOS device backups may include the **encrypted** database file; the key is device-only and is not restored to other devices.                                            |
| Savora backup files                            | Only when you create one: a passphrase-encrypted SQLCipher file handed to the share sheet, where you choose its destination. No bank tokens inside. See "Backup files" below.                                        |
| Analytics, telemetry, crash reporting, or ads? | None. None of these SDKs are installed.                                                                                                                                                                              |
| AI services?                                   | None.                                                                                                                                                                                                                |
| Demo data                                      | Fictional, in-memory, opt-in, and always shown under a "DEMO DATA" banner. Never written to the database.                                                                                                            |
| Deleting data                                  | Settings → "Delete all local data" deletes the database file, its key, bank access tokens, and connector settings. This is irreversible. It does not revoke bank access at Plaid; disconnect banks first for that.   |

## Encryption

Design: [ADR 0006](decisions/0006-encrypted-local-database.md).

- The app **fails closed**: if `PRAGMA cipher_version` returns nothing (SQLCipher not linked, for
  example in Expo Go), it refuses to open the database and explains why, instead of silently
  writing plaintext.
- The key is generated with the platform's cryptographic RNG (`expo-crypto`
  `getRandomBytesAsync`) and applied as a raw key (`PRAGMA key = "x'…'"`). There is no custom
  cryptography.
- If the key can't be read from secure storage, the app reports an error rather than generating
  a new key. If the database can't be decrypted, the user can explicitly erase it and start over.

**Verification (2026-11-30, iPhone 16 Pro simulator running iOS 18.6, Debug build):**

1. The app opened past the encryption gate, which shows SQLCipher reported a version.
2. `savora.db` began with random bytes (`6dbd c1ba …`) rather than the plaintext header
   `SQLite format 3`.
3. Plain `sqlite3 savora.db "select count(*) from sqlite_master"` failed with
   `file is not a database`.
4. Neither `savora.db` nor `savora.db-wal` contained the seeded category names or `CREATE TABLE`
   text. The same search found plaintext in a control, unencrypted database.

This check is manual. It has not yet been repeated on Android or on a physical device.

## Backup files

Design: [ADR 0010](decisions/0010-encrypted-backup.md). Settings → Backup and restore.

- A backup is written by SQLCipher's `sqlcipher_export` into a new file keyed with your
  passphrase (PBKDF2-HMAC-SHA512, random salt, AES-256, per-page HMAC). The passphrase is bound
  as a parameter, never stored, and cannot be recovered.
- The file is created in the app's cache, given to the share sheet, and deleted when the sheet
  closes. Where it goes next (Files, AirDrop, a drive) is your choice; Savora sends it nowhere.
- Backups contain no Plaid access tokens and no connector settings.
- Restoring verifies the file, shows what it contains, and replaces local data only after you
  confirm. The restored data is re-encrypted with this device's key.

**Verification (2026-12-03):** `sh scripts/sqlcipher-backup-check/run.sh` compiles the SQLCipher
4.17.0 amalgamation vendored by expo-sqlite (CommonCrypto, as on iOS) and runs the backup SQL.
All checks passed: the backup contains no plaintext marker, schema text, or SQLite header;
plain SQLite cannot read it; a wrong passphrase is rejected without affecting the live database;
the correct one restores all rows and indexes into a staging file that opens only with the device
key. The full create → share → restore flow on a device is in the
[manual checklist](manual-test-checklist.md) and has not been run yet.

## Principles

1. **On-device by default.** Storage, categorization, calculations, and future AI inference run
   locally. The app is fully usable offline.
2. **No hosted AI.** Financial data is never sent to OpenAI, Anthropic, Google, or any other LLM
   provider.
3. **No tracking.** No analytics, telemetry, or third-party SDKs that phone home.
4. **Minimal, explicit network use.** The only network feature is the optional bank connection,
   which you set up explicitly and which syncs only when you tap Sync now.
5. **No secrets in the client.** No API secrets, bank credentials, or encryption keys in source
   code, app bundles, or the repository.
6. **No sensitive logs.** `console` usage is a lint error. Logs must never contain amounts,
   descriptions, merchants, account names, or tokens.

## Bank connections (optional)

Design: [ADR 0009](decisions/0009-bank-connector.md). Setup:
[services/bank-connector/README.md](../services/bank-connector/README.md).

```text
Phone ──HTTP on your Wi-Fi──► your connector (your Mac) ──HTTPS──► Plaid ──► your bank
```

| Sent                                     | From → to                 | Why                                          |
| ---------------------------------------- | ------------------------- | -------------------------------------------- |
| Pairing token                            | Phone → connector         | Proves the request comes from your app       |
| Bank access token (per connection)       | Phone → connector → Plaid | Identifies which bank connection to read     |
| Sync cursor                              | Phone → connector → Plaid | Asks only for changes since the last sync    |
| Transactions, account names and balances | Plaid → connector → phone | The data being synced                        |
| Plaid `client_id` / `secret`             | Connector → Plaid         | Plaid API credentials, only on the connector |

- **Not sent anywhere:** your existing Savora data (categories, goals, plans, manual or CSV
  transactions). The connector only relays Plaid data back to you.
- **Where secrets live:** Plaid credentials are only in the connector's `.env` (git-ignored).
  Bank access tokens are only in the phone's secure storage, never in the database or logs.
- **The connector is stateless.** It writes nothing to disk and logs only method, path, status,
  and duration. Tests assert that tokens and transaction details never appear in its logs.
- **Network caveat:** phone ↔ connector traffic is plain HTTP on your local network. Use it with
  mock or sandbox data. Add TLS before connecting real accounts (see the connector README). iOS
  allows only local-network HTTP for the app (`NSAllowsLocalNetworking`); arbitrary HTTP stays
  blocked.
- **Your controls:** you choose which accounts to include, sync is manual, and **Disconnect**
  revokes access at Plaid and deletes the device token, with a separate choice to keep or delete
  synced transactions.
- Bank sync is optional. Manual entry and CSV import work without it.
- **Current limitation:** only mock mode can complete a connection from the app. Sandbox and
  production need the Plaid Link screen, which is not integrated yet.

## Data at trust boundaries

All external input (CSV files, bank responses, user forms, and any future AI output) is parsed
with the Zod schemas in `@savora/finance-models` before it is used or stored. AI output is never
trusted as a source of financial numbers.
