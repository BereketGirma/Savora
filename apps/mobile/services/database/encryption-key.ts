import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY_NAME = 'savora.db.key.v1';
const KEY_BYTES = 32; // 256-bit SQLCipher raw key

const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  // Readable only while unlocked, never migrated to another device via backups.
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Returns the database key as 64 hex characters, generating and storing one on first use.
 * Uses the async native RNG: the sync variant may fall back to Math.random in development.
 * Throws (rather than generating a new key) if secure storage cannot be read, so an existing
 * database is never orphaned by a transient keychain error.
 */
export async function getOrCreateDatabaseKey(): Promise<{ keyHex: string; created: boolean }> {
  const existing = await SecureStore.getItemAsync(KEY_NAME, STORE_OPTIONS);
  if (existing !== null) {
    if (!/^[0-9a-f]{64}$/.test(existing)) throw new Error('Stored database key is malformed');
    return { keyHex: existing, created: false };
  }
  const keyHex = toHex(await getRandomBytesAsync(KEY_BYTES));
  await SecureStore.setItemAsync(KEY_NAME, keyHex, STORE_OPTIONS);
  return { keyHex, created: true };
}

export async function deleteDatabaseKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_NAME, STORE_OPTIONS);
}
