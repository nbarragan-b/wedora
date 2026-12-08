import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { useColors } from '@/ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
function icon(name: IconName) {
  return function TabBarIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />;
  };
}

export default function AppTabs() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Resumen', tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="proveedores" options={{ title: 'Proveedores', tabBarIcon: icon('briefcase-outline') }} />
      <Tabs.Screen name="invitados" options={{ title: 'Invitados', tabBarIcon: icon('people-outline') }} />
      <Tabs.Screen name="tareas" options={{ title: 'Tareas', tabBarIcon: icon('checkbox-outline') }} />
      <Tabs.Screen name="mas" options={{ title: 'Más', tabBarIcon: icon('ellipsis-horizontal') }} />
    </Tabs>
  );
}
