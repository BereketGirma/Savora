import { type BackupInfo, checkBackupPassphrase } from '@savora/finance-db';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { SectionHeader } from '@/components/SectionHeader';
import { TextField } from '@/components/TextField';
import { useDatabase } from '@/hooks/database-context';
import {
  createAndShareBackup,
  type PickedBackup,
  pickBackupFile,
} from '@/services/backup/backup-io';
import { DatabaseOpenError } from '@/services/database/open-database';
import { userMessage } from '@/services/errors';
import { spacing } from '@/theme';

type Picked = Extract<PickedBackup, { status: 'ok' }>;

const PASSPHRASE_INPUT = {
  secureTextEntry: true,
  autoCapitalize: 'none',
  autoCorrect: false,
  autoComplete: 'off',
  spellCheck: false,
} as const;

function describe(info: BackupInfo): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return `${plural(info.accountCount, 'account')} and ${plural(info.transactionCount, 'transaction')}`;
}

function restoreErrorMessage(error: unknown): string {
  if (error instanceof DatabaseOpenError) {
    return `${error.message} Your previous data was kept.`;
  }
  return userMessage(error);
}

export default function BackupScreen() {
  const { state, stageRestore, confirmRestore, cancelRestore } = useDatabase();
  const database = state.status === 'ready' ? state.database : null;

  const [passphrase, setPassphrase] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const [picked, setPicked] = useState<Picked | null>(null);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The picker's copy of a backup file is deleted when another file is chosen or on leaving.
  useEffect(() => () => picked?.discard(), [picked]);

  const passphraseProblem = passphrase ? checkBackupPassphrase(passphrase) : null;
  const mismatch = confirmation.length > 0 && confirmation !== passphrase;
  const canBackUp =
    database !== null &&
    !busy &&
    passphrase.length > 0 &&
    !passphraseProblem &&
    !mismatch &&
    confirmation === passphrase;

  const createBackup = async () => {
    if (!database) return;
    setBusy(true);
    setBackupError(null);
    setBackupNotice(null);
    try {
      const info = await createAndShareBackup((path) => database.exportBackup(path, passphrase));
      setPassphrase('');
      setConfirmation('');
      setBackupNotice(
        `Backup created with ${describe(info)}. If you saved it, keep the file and your passphrase in separate safe places.`,
      );
    } catch (error) {
      setBackupError(userMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = async () => {
    setRestoreError(null);
    const result = await pickBackupFile();
    if (result.status === 'canceled') return;
    if (result.status === 'error') {
      setRestoreError(result.message);
      return;
    }
    setPicked(result);
  };

  const verifyAndRestore = async () => {
    if (!picked) return;
    setBusy(true);
    setRestoreError(null);
    let info: BackupInfo;
    try {
      info = await stageRestore(picked.path, restorePassphrase);
    } catch (error) {
      setRestoreError(userMessage(error));
      setBusy(false);
      return;
    }
    setBusy(false);
    Alert.alert(
      'Replace all data on this device?',
      `The backup is valid and contains ${describe(info)}. Restoring permanently replaces every account, transaction, category, goal, and plan on this device with the backup's contents. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: cancelRestore },
        {
          text: 'Replace my data',
          style: 'destructive',
          onPress: () => {
            // This screen unmounts while the database reopens, so report with alerts only.
            void confirmRestore().then(
              ({ needsReconnect }) =>
                Alert.alert(
                  'Backup restored',
                  needsReconnect > 0
                    ? `Your data was restored. ${needsReconnect} bank connection${needsReconnect === 1 ? ' needs' : 's need'} to be reconnected on this device, in Settings › Bank connections.`
                    : 'Your data was restored.',
                ),
              (error: unknown) => Alert.alert('Restore failed', restoreErrorMessage(error)),
            );
          },
        },
      ],
    );
  };

  return (
    <FormScreen>
      <SectionHeader title="Create a backup" />
      <Card>
        <AppText>
          A backup is one file containing your accounts, transactions, categories, goals, and plans,
          encrypted with a passphrase you choose. Save it to Files, a computer, or a drive you
          trust.
        </AppText>
        <AppText variant="caption" color="textMuted">
          Bank access keys are never included. Savora cannot recover a forgotten passphrase, and
          without it the backup cannot be opened.
        </AppText>
      </Card>
      <TextField
        label="Backup passphrase"
        value={passphrase}
        onChangeText={setPassphrase}
        hint="At least 12 characters. A few unrelated words work well."
        error={passphraseProblem}
        {...PASSPHRASE_INPUT}
      />
      <TextField
        label="Confirm passphrase"
        value={confirmation}
        onChangeText={setConfirmation}
        error={mismatch ? 'The passphrases do not match.' : null}
        {...PASSPHRASE_INPUT}
      />
      <FormError message={backupError} />
      {backupNotice ? (
        <Card accessibilityLiveRegion="polite">
          <AppText>{backupNotice}</AppText>
        </Card>
      ) : null}
      <Button
        label={busy ? 'Working…' : 'Create and share backup'}
        onPress={() => void createBackup()}
        disabled={!canBackUp}
        block
      />

      <SectionHeader title="Restore from a backup" />
      <Card>
        <AppText>
          Restoring replaces all data on this device with the backup. Create a backup of the current
          data first if you might need it.
        </AppText>
        <AppText variant="caption" color="textMuted">
          Banks connected in the backup must be reconnected on a new device. Banks connected only on
          this device are removed without being revoked, so disconnect them first.
        </AppText>
      </Card>
      <View style={styles.row}>
        <Button
          label={picked ? 'Choose a different file' : 'Choose backup file'}
          variant="secondary"
          onPress={() => void chooseFile()}
          disabled={busy}
          block
        />
        {picked ? (
          <AppText variant="caption" color="textSecondary">
            Selected: {picked.name}
          </AppText>
        ) : null}
      </View>
      {picked ? (
        <>
          <TextField
            label="Passphrase for this backup"
            value={restorePassphrase}
            onChangeText={setRestorePassphrase}
            {...PASSPHRASE_INPUT}
          />
          <Button
            label={busy ? 'Checking…' : 'Verify and restore'}
            variant="destructive"
            onPress={() => void verifyAndRestore()}
            disabled={busy || restorePassphrase.length === 0}
            block
          />
        </>
      ) : null}
      <FormError message={restoreError} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm },
});
