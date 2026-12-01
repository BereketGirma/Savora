import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  AccessTokenRequestSchema,
  type ConnectorMode,
  ExchangeRequestSchema,
  SyncRequestSchema,
} from '@savora/finance-models';
import type { z } from 'zod';
import { mockPublicToken } from './mock-plaid';
import { PlaidError, type PlaidApi } from './plaid';
import { translateAccount, translateSync } from './translate';

export const CONNECTOR_VERSION = '0.1.0';
const MAX_BODY_BYTES = 64 * 1024;

export interface ServerDeps {
  mode: ConnectorMode;
  pairingToken: string;
  plaid: PlaidApi;
  /** Receives one line per request: method, path, status, duration. Never bodies or tokens. */
  log: (line: string) => void;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(json),
    'Cache-Control': 'no-store',
  });
  res.end(json);
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Oversized bodies are drained (not stored) so the client still receives the 413; anything
      // absurdly large is cut off outright.
      if (size > MAX_BODY_BYTES * 16) req.destroy();
      else if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, 'payload_too_large', 'Request body is too large'));
        return;
      }
      try {
        resolve(chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'invalid_json', 'Request body must be JSON'));
      }
    });
    req.on('error', reject);
  });
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, 'invalid_request', 'Request body is invalid');
  return parsed.data;
}

/** Constant-time check of the `Authorization: Bearer …` header. */
function isAuthorized(req: IncomingMessage, pairingToken: string): boolean {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) return false;
  const given = Buffer.from(header.slice('Bearer '.length));
  const expected = Buffer.from(pairingToken);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The connector's HTTP API. Stateless: it stores no tokens or transactions. Every route except
 * `/v1/health` requires the pairing token. Plaid access tokens arrive in request bodies (the app
 * keeps them in secure storage) and are used for the single Plaid call, then discarded.
 */
export function createConnectorServer(deps: ServerDeps): Server {
  const routes: Record<string, (body: unknown) => Promise<unknown>> = {
    'POST /v1/link-token': async () => {
      const token = await deps.plaid.createLinkToken('savora-user');
      return {
        linkToken: token.link_token,
        expiration: token.expiration,
        ...(deps.mode === 'mock' ? { mockPublicToken: mockPublicToken() } : {}),
      };
    },
    'POST /v1/exchange': async (body) => {
      const { publicToken } = parse(ExchangeRequestSchema, body);
      const exchanged = await deps.plaid.exchangePublicToken(publicToken);
      return {
        accessToken: exchanged.access_token,
        itemId: exchanged.item_id,
        institutionName: await deps.plaid.institutionName(exchanged.access_token),
      };
    },
    'POST /v1/accounts': async (body) => {
      const { accessToken } = parse(AccessTokenRequestSchema, body);
      const accounts = await deps.plaid.getAccounts(accessToken);
      return { accounts: accounts.map(translateAccount).filter((a) => a !== null) };
    },
    'POST /v1/transactions/sync': async (body) => {
      const { accessToken, cursor } = parse(SyncRequestSchema, body);
      return translateSync(await deps.plaid.syncTransactions(accessToken, cursor));
    },
    'POST /v1/item/remove': async (body) => {
      const { accessToken } = parse(AccessTokenRequestSchema, body);
      await deps.plaid.removeItem(accessToken);
      return { removed: true };
    },
  };

  return createServer((req, res) => {
    const started = Date.now();
    const path = (req.url ?? '/').split('?')[0]!;
    const route = `${req.method} ${path}`;
    const finish = (status: number, body: unknown) => {
      send(res, status, body);
      deps.log(`${req.method} ${path} ${status} ${Date.now() - started}ms`);
    };

    void (async () => {
      try {
        if (route === 'GET /v1/health') {
          finish(200, { ok: true, mode: deps.mode, version: CONNECTOR_VERSION });
          return;
        }
        const handler = routes[route];
        if (!handler) throw new HttpError(404, 'not_found', 'Unknown endpoint');
        if (!isAuthorized(req, deps.pairingToken))
          throw new HttpError(401, 'unauthorized', 'Missing or invalid pairing token');
        finish(200, await handler(await readBody(req)));
      } catch (error) {
        if (error instanceof HttpError) {
          finish(error.status, { error: { code: error.code, message: error.message } });
        } else if (error instanceof PlaidError) {
          finish(502, { error: { code: error.code, message: error.message } });
        } else {
          finish(500, {
            error: { code: 'internal_error', message: 'The connector hit an unexpected error' },
          });
        }
      }
    })();
  });
}
