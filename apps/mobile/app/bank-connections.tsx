import type { BankConnection, SyncResult } from '@savora/finance-db';
import type { BankAccount } from '@savora/finance-models';
import { formatMoney } from '@savora/finance-core';
import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { SectionHeader } from '@/components/SectionHeader';
import { StatusView } from '@/components/StatusView';
import { SwitchRow } from '@/components/SwitchRow';
import { TextField } from '@/components/TextField';
import { useMutation, useQuery } from '@/hooks/use-query';
import {
  beginConnection,
  completeConnection,
  disconnectBank,
  syncConnection,
} from '@/services/bank/bank-sync';
import {
  ConnectorError,
  type ConnectorSettings,
  createConnectorClient,
} from '@/services/bank/connector-client';
import {
  loadConnectorSettings,
  saveConnectorSettings,
  secureTokenStore,
} from '@/services/bank/secure-tokens';
import { formatIsoDate } from '@/services/dates';
import { colors, spacing } from '@/theme';

type Pending = { connection: BankConnection; accounts: BankAccount[]; chosen: string[] };

function describeResult(result: SyncResult): string {
  const parts = [`${result.added} new`, `${result.updated} updated`];
  if (result.removed) parts.push(`${result.removed} removed`);
  if (result.skippedDuplicates) parts.push(`${result.skippedDuplicates} already recorded`);
  if (result.skippedPending) parts.push(`${result.skippedPending} pending (added once posted)`);
  return `Synced: ${parts.join(', ')}.`;
}

function errorText(error: unknown): string {
  return error instanceof ConnectorError
    ? error.message
    : 'Something went wrong. Nothing was changed.';
}

export default function BankConnectionsScreen() {
  const mutate = useMutation();
  const connections = useQuery((r) => r.bankConnections.list(), []);

  const [settings, setSettings] = useState<ConnectorSettings | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [url, setUrl] = useState('');
  const [pairingToken, setPairingToken] = useState('');
  const [mode, setMode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    void loadConnectorSettings().then((saved) => {
      setSettings(saved);
      setUrl(saved?.url ?? '');
      setPairingToken(saved?.pairingToken ?? '');
      setSettingsLoaded(true);
    });
  }, []);

  const client = useMemo(() => {
    try {
      return settings ? createConnectorClient(settings) : null;
    } catch {
      return null;
    }
  }, [settings]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const saveAndTest = () =>
    run(async () => {
      const next = { url: url.trim(), pairingToken: pairingToken.trim() };
      const health = await createConnectorClient(next).health();
      await saveConnectorSettings(next);
      setSettings(next);
      setMode(health.mode);
      setNotice(`Connected to the bank connector (${health.mode} mode).`);
    });

  const connect = () =>
    run(async () => {
      if (!client) return;
      const { publicToken } = await beginConnection(client);
      const result = await mutate((r) =>
        completeConnection(r, client, secureTokenStore, publicToken),
      );
      setPending({ ...result, chosen: result.accounts.map((a) => a.accountId) });
    });

  const includeAccounts = () =>
    run(async () => {
      if (!client || !pending) return;
      const chosen = pending.accounts.filter((a) => pending.chosen.includes(a.accountId));
      if (chosen.length === 0) {
        setError('Choose at least one account, or disconnect this bank.');
        return;
      }
      await mutate((r) => r.bankConnections.linkAccounts(pending.connection.id, chosen));
      const result = await mutate((r) =>
        syncConnection(r, client, secureTokenStore, pending.connection.id),
      );
      setPending(null);
      setNotice(describeResult(result));
    });

  const sync = (connection: BankConnection) =>
    run(async () => {
      if (!client) throw new ConnectorError('no_settings', 'Set up the connector first.');
      const result = await mutate((r) =>
        syncConnection(r, client, secureTokenStore, connection.id),
      );
      setNotice(describeResult(result));
    });

  const disconnect = (connection: BankConnection, deleteData: boolean) =>
    run(async () => {
      const { revoked } = await mutate((r) =>
        disconnectBank(r, client, secureTokenStore, connection.id, { deleteData }),
      );
      setNotice(
        revoked
          ? 'Disconnected. Savora’s access to this bank was revoked.'
          : 'Disconnected on this device, but revoking access could not be confirmed. You can also remove Savora’s access from your bank’s website.',
      );
    });

  const confirmDisconnect = (connection: BankConnection) =>
    Alert.alert(
      `Disconnect ${connection.institutionName ?? 'this bank'}?`,
      'Savora will ask the bank to revoke access and delete the access key from this device. Choose whether to keep the transactions already synced.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Disconnect, keep data', onPress: () => void disconnect(connection, false) },
        {
          text: 'Disconnect and delete data',
          style: 'destructive',
          onPress: () => void disconnect(connection, true),
        },
      ],
    );

  if (!settingsLoaded) return <StatusView loading />;

  return (
    <FormScreen>
      <Card>
        <AppText variant="bodyStrong">What leaves this device</AppText>
        <AppText variant="caption" color="textSecondary">
          Bank connections are optional. When you sync, this device sends the bank access key to
          your own connector (running on your Mac), which asks Plaid for new transactions and passes
          them straight back. The connector stores nothing. Plaid and your bank see the request. No
          other service receives your data. Without a connection, Savora works fully offline.
        </AppText>
      </Card>
      <FormError message={error} />
      {notice ? (
        <Card style={styles.notice}>
          <AppText>{notice}</AppText>
        </Card>
      ) : null}

      <SectionHeader title="Connector" caption="Start it on your Mac with: npm run connector" />
      <Card>
        <TextField
          label="Connector URL"
          value={url}
          onChangeText={setUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="http://192.168.1.20:8787"
        />
        <TextField
          label="Pairing token"
          value={pairingToken}
          onChangeText={setPairingToken}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          hint="The CONNECTOR_PAIRING_TOKEN from the connector's .env file."
        />
        <Button
          label={busy ? 'Checking…' : 'Save and test'}
          onPress={() => void saveAndTest()}
          disabled={busy || !url || !pairingToken}
        />
        {mode ? (
          <AppText variant="caption" color="textMuted">
            Mode: {mode}
            {mode === 'mock' ? ' (a fake bank for trying things out)' : ''}
          </AppText>
        ) : null}
      </Card>

      {pending ? (
        <>
          <SectionHeader title="Choose accounts" caption="Only these will be synced into Savora" />
          <Card>
            {pending.accounts.map((account) => (
              <SwitchRow
                key={account.accountId}
                label={`${account.name}${account.mask ? ` ••${account.mask}` : ''}`}
                description={
                  account.currentBalanceMinor === null
                    ? account.type
                    : `${account.type} · ${formatMoney(account.currentBalanceMinor, account.currency)}`
                }
                value={pending.chosen.includes(account.accountId)}
                onValueChange={(on) =>
                  setPending({
                    ...pending,
                    chosen: on
                      ? [...pending.chosen, account.accountId]
                      : pending.chosen.filter((id) => id !== account.accountId),
                  })
                }
              />
            ))}
            <Button
              label={busy ? 'Importing…' : 'Add these accounts and sync'}
              onPress={() => void includeAccounts()}
              disabled={busy}
            />
          </Card>
        </>
      ) : null}

      <SectionHeader title="Connected banks" />
      <StatusView
        loading={connections.status === 'loading' && !connections.data}
        error={connections.status === 'error' ? connections.error : null}
      />
      {connections.data?.length === 0 ? (
        <AppText color="textSecondary">No banks connected.</AppText>
      ) : null}
      {connections.data?.map((connection) => (
        <Card key={connection.id}>
          <AppText variant="bodyStrong">{connection.institutionName ?? 'Bank'}</AppText>
          <AppText
            variant="caption"
            color={connection.status === 'error' ? 'negative' : 'textMuted'}
          >
            {connection.status === 'error'
              ? (connection.lastError ?? 'Sync failed')
              : connection.lastSyncedAt
                ? `Last synced ${formatIsoDate(connection.lastSyncedAt.slice(0, 10))}`
                : 'Not synced yet'}
            {` · ${connection.accountIds.length} account${connection.accountIds.length === 1 ? '' : 's'}`}
          </AppText>
          <View style={styles.actions}>
            <Button
              label="Sync now"
              onPress={() => void sync(connection)}
              disabled={busy || !client}
            />
            <Button
              label="Disconnect"
              variant="destructive"
              onPress={() => confirmDisconnect(connection)}
              disabled={busy}
            />
          </View>
        </Card>
      ))}
      <Button
        label={busy ? 'Working…' : 'Connect a bank'}
        onPress={() => void connect()}
        disabled={busy || !client || Boolean(pending)}
        block
      />
      {!client ? (
        <AppText variant="caption" color="textMuted">
          Save the connector settings above first.
        </AppText>
      ) : null}
      <AppText variant="caption" color="textMuted">
        Sync runs when you tap Sync now. Background sync is not supported yet.
      </AppText>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: colors.accentSubtle },
  actions: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
});
