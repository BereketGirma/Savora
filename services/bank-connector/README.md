# Savora bank connector

A small, **stateless** server that lets the Savora app sync transactions from banks through
[Plaid](https://plaid.com) without the Plaid secret ever being in the app. It runs on your own
computer. See [ADR 0009](../../docs/decisions/0009-bank-connector.md) and the
[privacy model](../../docs/privacy.md).

```text
Phone (Savora) ──HTTP on your Wi-Fi──► connector (your Mac) ──HTTPS──► Plaid ──► your bank
   access token in Keychain              holds Plaid secret, stores nothing
```

## Quick start (mock mode, no Plaid account)

```bash
cp services/bank-connector/.env.example services/bank-connector/.env
npm run generate-token --workspace @savora/bank-connector   # paste into CONNECTOR_PAIRING_TOKEN
npm run connector                                            # from the repo root
```

The connector prints a URL such as `http://192.168.1.20:8787`. In the app, open **Settings → Bank
connections**, enter that URL and the pairing token, tap **Save and test**, then **Connect a
bank**. Mock mode serves a fake "Mock Bank" with a year of sample transactions.

For the iOS simulator on the same Mac you can use `http://127.0.0.1:8787` (set
`CONNECTOR_HOST=127.0.0.1` to keep it off your network).

## Modes

| `PLAID_MODE`     | Needs keys | What it does                                                          |
| ---------------- | ---------- | --------------------------------------------------------------------- |
| `mock` (default) | No         | Built-in fake bank. Deterministic data, nothing leaves your computer. |
| `sandbox`        | Yes        | Plaid Sandbox (fake banks run by Plaid).                              |
| `production`     | Yes        | Real banks. Do not use until the limitations below are addressed.     |

The app does not yet include the Plaid Link screen, which real and sandbox connections need to
log in to a bank. Today, only mock mode can complete a connection from the app. The connector's
sandbox and production code paths are implemented and unit-tested against a fake `fetch`, but
they have not been run against Plaid.

## API

All routes except health require `Authorization: Bearer <CONNECTOR_PAIRING_TOKEN>`. Bodies are
JSON (64 KB maximum). Request and response shapes are defined once in
`packages/finance-models/src/bank-connector-api.ts` and validated on both sides.

| Route                        | Purpose                                                            |
| ---------------------------- | ------------------------------------------------------------------ |
| `GET /v1/health`             | Mode and version (no auth)                                         |
| `POST /v1/link-token`        | Start a Plaid Link session (mock mode also returns a public token) |
| `POST /v1/exchange`          | Public token → access token (returned to the app, not stored)      |
| `POST /v1/accounts`          | Accounts for an access token                                       |
| `POST /v1/transactions/sync` | Incremental sync via Plaid `/transactions/sync`                    |
| `POST /v1/item/remove`       | Revoke the connection at Plaid                                     |

## Security notes and limitations

- **Plain HTTP on your local network.** Anyone on the same Wi-Fi who can capture traffic could
  read access tokens and transactions. That is acceptable for mock or sandbox data. For real bank
  data, put TLS in front (for example a private network such as Tailscale, or a reverse proxy
  with a trusted certificate) before using `production`.
- The pairing token is compared in constant time. Logs contain only method, path, status, and
  duration, never bodies, tokens, or transaction data (tests enforce this).
- Stateless: nothing is written to disk. Access tokens arrive with each request from the app's
  secure storage.
- No rate limiting. It is intended for one person on a trusted network.
- Sync is manual (Sync now). Background sync and Plaid webhooks are not implemented.
