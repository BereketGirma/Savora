import type { ReactNode } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDatabase } from '@/hooks/database-context';
import { colors, spacing } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { EmptyState } from './EmptyState';

/** Renders children only once the encrypted database is open; otherwise explains why not. */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const { state, resetAllData } = useDatabase();

  if (state.status === 'ready') return children;

  if (state.status === 'opening') {
    return (
      <View style={[styles.fill, styles.center]}>
        <ActivityIndicator color={colors.accent} size="large" />
        <AppText color="textSecondary">Unlocking your data…</AppText>
      </View>
    );
  }

  const { error } = state;
  const confirmReset = () =>
    Alert.alert(
      'Erase local data?',
      'This permanently deletes the unreadable database on this device and starts over. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Erase', style: 'destructive', onPress: () => void resetAllData() },
      ],
    );

  return (
    <SafeAreaView style={[styles.fill, styles.padded]}>
      <EmptyState
        icon={
          error.code === 'encryption_unavailable' ? 'lock-open-outline' : 'alert-circle-outline'
        }
        title={
          error.code === 'encryption_unavailable'
            ? 'Encrypted storage unavailable'
            : error.code === 'cannot_decrypt'
              ? 'Local data cannot be unlocked'
              : 'Could not open local data'
        }
        message={error.message}
        action={
          error.code === 'cannot_decrypt' ? (
            <Button label="Erase and start over" variant="destructive" onPress={confirmReset} />
          ) : undefined
        }
      />
      {__DEV__ && error.detail ? (
        <AppText variant="caption" color="textMuted">
          {String(error.detail)}
        </AppText>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  padded: { padding: spacing.lg, gap: spacing.md },
});
