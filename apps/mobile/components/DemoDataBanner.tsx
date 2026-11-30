import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, MIN_TOUCH_TARGET, radii, spacing } from '@/theme';
import { AppText } from './AppText';

interface DemoDataBannerProps {
  onExit: () => void;
}

/**
 * Persistent marker shown whenever demo data is on screen, so sample figures can never be
 * mistaken for the user's real finances.
 */
export function DemoDataBanner({ onExit }: DemoDataBannerProps) {
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Ionicons name="flask-outline" size={20} color={colors.demo} importantForAccessibility="no" />
      <View style={styles.text}>
        <AppText variant="label" color="demo">
          DEMO DATA
        </AppText>
        <AppText variant="caption" color="demo">
          These are sample figures, not your finances. Nothing is saved.
        </AppText>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Exit demo preview"
        onPress={onExit}
        hitSlop={spacing.sm}
        style={styles.exit}
      >
        <AppText variant="label" color="demo">
          Exit
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.demoBorder,
    backgroundColor: colors.demoSoft,
  },
  text: { flex: 1, gap: spacing.xxs },
  exit: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: spacing.sm },
});
