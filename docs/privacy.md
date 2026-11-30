# Privacy model

Savora handles highly sensitive data. Every feature must fit this model. Any change that sends
data off the device must update this document **before** it ships.

## Current state (Phase 2)

| Question                                       | Answer                                                                                                                                                                                                                                               |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What financial data is stored?                 | Accounts, transactions, categories, and saved CSV column formats, in a local SQLite database on the device.                                                                                                                                          |
| Is it encrypted?                               | **Yes.** SQLCipher with a random 256-bit key. See "Encryption" below for how this was verified.                                                                                                                                                      |
| Where is the key?                              | `expo-secure-store` (iOS Keychain / Android Keystore-backed), `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. It is never written to logs, files, or the database.                                                                                                 |
| What leaves the device?                        | **Nothing** from the app. CSV files are read locally, and the picker's cached copy is deleted right after reading. (In development, the Expo dev server serves the JS bundle over your local network. That is a development tool, not app behavior.) |
| Backups                                        | Android Auto Backup is disabled for the app. iOS device backups may include the **encrypted** database file; the key is device-only and is not restored to other devices.                                                                            |
| Analytics, telemetry, crash reporting, or ads? | None. None of these SDKs are installed.                                                                                                                                                                                                              |
| AI services?                                   | None.                                                                                                                                                                                                                                                |
| Demo data                                      | Fictional, in-memory, opt-in, and always shown under a "DEMO DATA" banner. Never written to the database.                                                                                                                                            |
| Deleting data                                  | Settings → "Delete all local data" deletes the database file and its key. This is irreversible.                                                                                                                                                      |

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

## Principles

1. **On-device by default.** Storage, categorization, calculations, and future AI inference run
   locally. The app is fully usable offline.
2. **No hosted AI.** Financial data is never sent to OpenAI, Anthropic, Google, or any other LLM
   provider.
3. **No tracking.** No analytics, telemetry, or third-party SDKs that phone home.
4. **Minimal, explicit network use.** The only planned network feature is the optional bank
   connection (Phase 4), which requires explicit user authorization.
5. **No secrets in the client.** No API secrets, bank credentials, or encryption keys in source
   code, app bundles, or the repository.
6. **No sensitive logs.** `console` usage is a lint error. Logs must never contain amounts,
   descriptions, merchants, account names, or tokens.

## Planned bank connection data flow (Phase 4)

```text
Device ──(1) request link_token──► bank-connector ──► Plaid
Device ◄─(2) Plaid Link UI (user authenticates with bank directly)
Device ──(3) public_token────────► bank-connector ──► Plaid (exchange → access_token)
Device ◄─(4) transactions ──────── bank-connector ◄── Plaid
```

- Plaid `client_id`/`secret` exist **only** on the bank-connector server and are never shipped
  in the app.
- Data that leaves the device: the user's request to connect, plus tokens identifying the
  connection. Bank transaction data necessarily passes through Plaid and the connector to reach
  the device. The connector should be stateless with respect to transactions.
- Users can disconnect (revoke the Plaid item) and, separately, delete locally stored data.
- Bank sync is optional; manual entry and CSV import keep working without it.

## Data at trust boundaries

All external input (CSV files, bank responses, user forms, and any future AI output) is parsed
with the Zod schemas in `@savora/finance-models` before it is used or stored. AI output is never
trusted as a source of financial numbers.
