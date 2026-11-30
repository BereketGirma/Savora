import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radii, spacing } from '@/theme';
import { AppText } from './AppText';
import { Card } from './Card';

interface EmptyStateProps {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  message: string;
  /** Optional call to action, e.g. a `Button`. */
  action?: ReactNode;
}

export function EmptyState({ icon, title, message, action }: EmptyStateProps) {
  return (
    <Card style={styles.card}>
      <View style={styles.iconWrap} importantForAccessibility="no-hide-descendants">
        <Ionicons name={icon} size={28} color={colors.accent} />
      </View>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      <AppText color="textSecondary">{message}</AppText>
      {action}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, paddingVertical: spacing.xl },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: radii.md,
    backgroundColor: colors.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
