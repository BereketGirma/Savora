import Ionicons from '@expo/vector-icons/Ionicons';
import type { Insight } from '@savora/finance-core';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, spacing } from '@/theme';
import { AppText } from './AppText';
import { Card } from './Card';

/** Deterministic insights; goal-related ones open the goal. */
export function InsightsList({ insights }: { insights: readonly Insight[] }) {
  return (
    <Card style={styles.card}>
      {insights.map((insight, index) => {
        const content = (
          <View style={[styles.row, index > 0 && styles.divider]}>
            <Ionicons
              name={insight.tone === 'warning' ? 'alert-circle-outline' : 'bulb-outline'}
              size={20}
              color={insight.tone === 'warning' ? colors.negative : colors.accent}
              importantForAccessibility="no"
            />
            <View style={styles.text}>
              <AppText variant="bodyStrong">{insight.title}</AppText>
              <AppText variant="caption" color="textSecondary">
                {insight.detail}
              </AppText>
            </View>
          </View>
        );
        const goalId = insight.goalId;
        return goalId ? (
          <Pressable
            key={insight.id}
            accessibilityRole="button"
            accessibilityLabel={`${insight.title}. ${insight.detail}`}
            onPress={() => router.push({ pathname: '/goal/[id]', params: { id: goalId } })}
          >
            {content}
          </Pressable>
        ) : (
          <View
            key={insight.id}
            accessible
            accessibilityLabel={`${insight.title}. ${insight.detail}`}
          >
            {content}
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 0, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  text: { flex: 1, gap: spacing.xxs },
});
