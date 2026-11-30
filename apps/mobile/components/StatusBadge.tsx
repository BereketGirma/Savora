import type { GoalStatus } from '@savora/finance-core';
import { StyleSheet, View } from 'react-native';
import { STATUS_LABELS } from '@/services/plan-labels';
import { type ColorToken, radii, spacing } from '@/theme';
import { colors } from '@/theme';
import { AppText } from './AppText';

const TONES: Record<GoalStatus, { text: ColorToken; background: ColorToken }> = {
  complete: { text: 'positive', background: 'positiveSoft' },
  on_track: { text: 'positive', background: 'positiveSoft' },
  needs_changes: { text: 'accent', background: 'accentSoft' },
  out_of_reach: { text: 'negative', background: 'negativeSoft' },
  no_surplus: { text: 'textSecondary', background: 'surfaceMuted' },
};

export function StatusBadge({ status }: { status: GoalStatus }) {
  const tone = TONES[status];
  return (
    <View style={[styles.badge, { backgroundColor: colors[tone.background] }]}>
      <AppText variant="label" color={tone.text}>
        {STATUS_LABELS[status]}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
  },
});
