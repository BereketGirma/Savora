/* eslint-disable no-console -- the connector's only output is startup info and request lines. */
import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { loadConfig } from './config';
import { createMockPlaid } from './mock-plaid';
import { createPlaidClient } from './plaid';
import { createConnectorServer } from './server';

/** Minimal .env reader (KEY=value lines), so no extra dependency is needed. */
function readDotEnv(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const values: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values[match[1]!] = match[2]!.replace(/^(['"])(.*)\1$/, '$2');
  }
  return values;
}

function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address);
}

try {
  const config = loadConfig({
    ...readDotEnv(new URL('../.env', import.meta.url).pathname),
    ...process.env,
  });
  const plaid = config.plaid
    ? createPlaidClient(config.mode as 'sandbox' | 'production', config.plaid)
    : createMockPlaid();
  const server = createConnectorServer({
    mode: config.mode,
    pairingToken: config.pairingToken,
    plaid,
    log: (line) => console.log(`${new Date().toISOString()} ${line}`),
  });
  server.listen(config.port, config.host, () => {
    console.log(`Savora bank connector (${config.mode} mode) listening on port ${config.port}`);
    // Only a wildcard bind is reachable from the phone; otherwise show the bound address.
    const addresses = config.host === '0.0.0.0' ? lanAddresses() : [config.host];
    for (const address of addresses) {
      console.log(`  App connector URL: http://${address}:${config.port}`);
    }
    console.log(
      'Traffic is plain HTTP on your local network. Use mock or sandbox data only; see README.',
    );
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Failed to start');
  process.exit(1);
}
