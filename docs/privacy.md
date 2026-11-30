# Privacy model

Savora handles highly sensitive data. Every feature must fit this model. Any change that sends
data off the device must update this document **before** it ships.

## Current state (Phase 1)

| Question                                       | Answer                                                                                                                                                                     |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What financial data is stored?                 | **None.** There is no database yet.                                                                                                                                        |
| Is anything encrypted?                         | **Not applicable yet.** No financial data is persisted. Savora makes no encryption claims until encryption is implemented and tested (Phase 2).                            |
| What leaves the device?                        | **Nothing** from the app. (In development, the Expo dev server serves the JS bundle to your device over your local network. That is a development tool, not app behavior.) |
| Analytics, telemetry, crash reporting, or ads? | None. None of these SDKs are installed.                                                                                                                                    |
| AI services?                                   | None.                                                                                                                                                                      |
| Demo data                                      | Fictional, in-memory, opt-in, and always shown under a "DEMO DATA" banner. Never persisted.                                                                                |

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

## Planned encryption design (Phase 2)

- **Database:** SQLite with SQLCipher through `expo-sqlite`'s SQLCipher support. This requires an
  Expo development build; it does not work in Expo Go.
- **Key:** a 256-bit random key generated with a cryptographically secure platform RNG on first
  launch and stored in `expo-secure-store` (iOS Keychain / Android Keystore-backed storage), with
  device-only accessibility (no iCloud Keychain sync).
- **No custom cryptography.** Savora relies on SQLCipher and OS key storage.
- **Verification:** a test must show that the database file is unreadable without the key before
  the app claims encryption.
- **Key loss:** if secure storage is wiped, the local database cannot be decrypted. Export and
  backup options will be documented when added.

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
