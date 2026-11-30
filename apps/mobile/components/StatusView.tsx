import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors, spacing } from '@/theme';
import { AppText } from './AppText';

/** Inline loading / error indicator for data-backed sections. */
export function StatusView({ loading, error }: { loading?: boolean; error?: Error | null }) {
  if (error) {
    return (
      <View style={styles.container} accessibilityRole="alert">
        <AppText color="negative">Something went wrong loading your data.</AppText>
        {__DEV__ ? (
          <AppText variant="caption" color="textMuted">
            {error.message}
          </AppText>
        ) : null}
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator color={colors.accent} accessibilityLabel="Loading" />
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, alignItems: 'center', gap: spacing.xs },
});
