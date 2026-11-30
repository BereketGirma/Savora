import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { colors } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; title: string; icon: IconName; activeIcon: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { name: 'activity', title: 'Activity', icon: 'receipt-outline', activeIcon: 'receipt' },
  { name: 'goals', title: 'Goals', icon: 'flag-outline', activeIcon: 'flag' },
  { name: 'advisor', title: 'Advisor', icon: 'sparkles-outline', activeIcon: 'sparkles' },
  { name: 'settings', title: 'Settings', icon: 'settings-outline', activeIcon: 'settings' },
];

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      {TABS.map(({ name, title, icon, activeIcon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ size, focused }) => (
              <Ionicons
                name={focused ? activeIcon : icon}
                size={size}
                color={focused ? colors.accent : colors.textMuted}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
