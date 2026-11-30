import Constants from 'expo-constants';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { colors, spacing } from '@/theme';

const PRIVACY_FACTS = [
  'Your financial data stays on this device.',
  'No analytics, tracking, or advertising SDKs.',
  'No cloud AI services receive your data.',
  'Bank connections, when added, will be optional and require your explicit approval.',
];

export default function SettingsScreen() {
  const version = Constants.expoConfig?.version ?? 'unknown';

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
        <AppText>No financial data is stored yet.</AppText>
        <AppText variant="caption" color="textMuted">
          Encrypted local storage, data export, and deletion controls are planned for the next
          phase.
        </AppText>
      </Card>

      <SectionHeader title="About" />
      <Card>
        <AppText>Savora {version}</AppText>
        <AppText variant="caption" color="textMuted">
          Phase 1 preview build
        </AppText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
