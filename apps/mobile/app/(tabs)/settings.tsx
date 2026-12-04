import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ListRow } from '@/components/ListRow';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { useDatabase } from '@/hooks/database-context';
import { useQuery } from '@/hooks/use-query';
import { colors, spacing } from '@/theme';

const PRIVACY_FACTS = [
  'Your financial data stays on this device, in an encrypted database.',
  'No analytics, tracking, or advertising SDKs.',
  'No cloud AI services receive your data.',
  'Bank connections are optional and go only through your own connector. Nothing syncs unless you connect a bank.',
];

export default function SettingsScreen() {
  const version = Constants.expoConfig?.version ?? 'unknown';
  const { state, resetAllData } = useDatabase();
  const counts = useQuery(
    async (repos) => ({
      accounts: (await repos.accounts.list()).length,
      transactions: await repos.transactions.count(),
    }),
    [],
  );
  const [deleting, setDeleting] = useState(false);
  const cipherVersion = state.status === 'ready' ? state.database.cipherVersion : null;

  const confirmDeleteAll = () =>
    Alert.alert(
      'Delete all local data?',
      'This permanently erases every account, transaction, category, goal, and saved setting on this device, along with the encryption key and bank access keys. Disconnect banks first if you also want their access revoked. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: () => {
            setDeleting(true);
            void resetAllData().finally(() => setDeleting(false));
          },
        },
      ],
    );

  return (
    <Screen title="Settings" subtitle="Privacy, data, and preferences">
      <SectionHeader title="Privacy" />
      <Card>
        {PRIVACY_FACTS.map((fact, index) => (
          <View key={fact} style={[styles.row, index > 0 && styles.divider]}>
            <AppText>{fact}</AppText>
          </View>
        ))}
      </Card>

      <SectionHeader title="Data on this device" />
      <Card>
        <AppText variant="bodyStrong">
          {cipherVersion ? 'Encrypted with SQLCipher' : 'Encryption status unavailable'}
        </AppText>
        <AppText variant="caption" color="textMuted">
          {cipherVersion
            ? `SQLCipher ${cipherVersion} · 256-bit key kept in the device's secure storage and never backed up.`
            : 'The database is not open.'}
        </AppText>
        {counts.data ? (
          <AppText variant="caption" color="textMuted">
            {counts.data.accounts} account{counts.data.accounts === 1 ? '' : 's'} ·{' '}
            {counts.data.transactions} transaction{counts.data.transactions === 1 ? '' : 's'}
          </AppText>
        ) : null}
      </Card>
      <Card style={styles.list}>
        <ListRow
          title="Categories"
          subtitle="Rename, add, or mark as essential"
          onPress={() => router.push('/categories')}
        />
        <ListRow
          title="Import CSV"
          subtitle="Add transactions from a bank export"
          onPress={() => router.push('/import')}
          divider
        />
        <ListRow
          title="Bank connections"
          subtitle="Optional sync through your own connector"
          onPress={() => router.push('/bank-connections')}
          divider
        />
        <ListRow
          title="Recurring payments"
          subtitle="Confirm detected subscriptions and bills"
          onPress={() => router.push('/recurring')}
          divider
        />
        <ListRow
          title="Backup and restore"
          subtitle="Passphrase-encrypted file you keep"
          onPress={() => router.push('/backup')}
          divider
        />
      </Card>
      <Button
        label={deleting ? 'Deleting…' : 'Delete all local data'}
        variant="destructive"
        onPress={confirmDeleteAll}
        disabled={deleting}
        block
      />

      <SectionHeader title="About" />
      <Card>
        <AppText>Savora {version}</AppText>
        <AppText variant="caption" color="textMuted">
          Offline financial management preview
        </AppText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  list: { gap: 0, paddingVertical: spacing.xs },
});
