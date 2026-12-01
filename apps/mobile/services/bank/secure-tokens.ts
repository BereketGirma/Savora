import * as SecureStore from 'expo-secure-store';
import type { TokenStore } from './bank-sync';
import type { ConnectorSettings } from './connector-client';

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const SETTINGS_KEY = 'savora.connector.v1';
const tokenKey = (connectionId: string) => `savora.bank.${connectionId}`;

/** Plaid access tokens, one per connection, kept only in device secure storage. */
export const secureTokenStore: TokenStore = {
  get: (connectionId) => SecureStore.getItemAsync(tokenKey(connectionId), OPTIONS),
  set: (connectionId, accessToken) =>
    SecureStore.setItemAsync(tokenKey(connectionId), accessToken, OPTIONS),
  delete: (connectionId) => SecureStore.deleteItemAsync(tokenKey(connectionId), OPTIONS),
};

export async function loadConnectorSettings(): Promise<ConnectorSettings | null> {
  const raw = await SecureStore.getItemAsync(SETTINGS_KEY, OPTIONS);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ConnectorSettings>;
    return typeof value.url === 'string' && typeof value.pairingToken === 'string'
      ? { url: value.url, pairingToken: value.pairingToken }
      : null;
  } catch {
    return null;
  }
}

export async function saveConnectorSettings(settings: ConnectorSettings): Promise<void> {
  await SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(settings), OPTIONS);
}

/** Removes connector settings and the given connections' tokens (used by "Delete all data"). */
export async function deleteBankSecrets(connectionIds: readonly string[]): Promise<void> {
  await Promise.all(connectionIds.map((id) => secureTokenStore.delete(id).catch(() => undefined)));
  await SecureStore.deleteItemAsync(SETTINGS_KEY, OPTIONS).catch(() => undefined);
}
