# 0009: Local, stateless bank connector; tokens on the device

- **Status:** Accepted (2026-11-30)

## Context

Bank sync through Plaid requires a server-side secret (`client_id` + `secret`) that must never
ship in the app. Savora is personal and privacy-first: no cloud backend, and offline use must keep
working. The owner chose a connector on their own Mac, access tokens on the phone, and mock mode
until Plaid keys are available.

## Decision

- **`services/bank-connector`**: a small Node HTTP server (no framework; `zod` for validation),
  run with `tsx`. It holds the Plaid secret and talks to Plaid over HTTPS. It is **stateless**:
  no database and no files. It translates Plaid's shapes into a shared contract
  (`finance-models/bank-connector-api.ts`), including converting decimal amounts to integer
  minor units with the opposite sign, so the app never handles Plaid's float amounts.
- **Auth**: a 32+ character pairing token, configured in `.env` and entered once in the app.
  Checked in constant time on every route except health.
- **Access tokens** live only in the device's secure storage (`expo-secure-store`,
  `WHEN_UNLOCKED_THIS_DEVICE_ONLY`), one per connection, and are sent with each request. They
  are never stored in the database or logged.
- **Sync**: the app downloads all pages from its stored cursor, then applies them in one SQLite
  transaction and saves the new cursor. Any failure discards the batch, so the next sync restarts
  from the old cursor, as Plaid recommends. Pending transactions are skipped until they post.
  Transactions already entered by hand or from CSV (same account, date, amount, and merchant) are
  skipped. Balances of linked accounts are reconciled to the bank's current balance after every
  sync.
- **Account choice**: after connecting, the user picks which bank accounts to include. Only those
  become Savora accounts, and transactions for other accounts are ignored.
- **Disconnect**: revoke at Plaid (`/item/remove`), delete the device token, and remove the
  connection. The user chooses separately whether to keep the synced data. "Delete all local
  data" also removes bank tokens and connector settings.
- **Mock mode** is the default. It is a deterministic fake bank with Plaid-shaped responses, so
  the real translation code is exercised end to end in tests and in the app.
- **iOS networking**: App Transport Security keeps arbitrary HTTP loads off and allows only
  local-network HTTP (`NSAllowsLocalNetworking`).

## Consequences

- Sync only works while the Mac is on and reachable, which suits a personal setup.
- Traffic between phone and connector is plain HTTP on the LAN. That is acceptable for mock and
  sandbox data, and documented as a blocker for real data until TLS is added.
- Real and sandbox connections need the Plaid Link SDK (a native module) in the app. It is not
  added yet because it cannot be verified without Plaid keys.
- Because tokens are device-only, reinstalling the app or losing the device means reconnecting
  banks. Revoking at Plaid also requires the device that holds the token.
