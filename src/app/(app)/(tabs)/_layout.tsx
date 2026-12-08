import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { tabHeader, useIsDesktop } from '@/ui/AppHeader';
import { IconButton } from '@/ui/components';
import { useColors } from '@/ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
function icon(name: IconName) {
  return function TabBarIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />;
  };
}

/** Cuatro pestañas. En escritorio no hay barra de abajo: la reemplaza la barra lateral. */
export default function AppTabs() {
  const c = useColors();
  const desktop = useIsDesktop();
  return (
    <Tabs
      tabBar={desktop ? () => null : undefined}
      screenOptions={{
        // Cada pestaña (salvo el Inicio) tiene su Stack con header propio.
        headerShown: false,
        // Al salir de una pestaña, su Stack vuelve a la lista: al tocarla otra vez se ve la pantalla inicial.
        popToTopOnBlur: true,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
          headerShown: true,
          tabBarIcon: icon('home-outline'),
          ...(desktop
            ? { header: tabHeader }
            : {
                // Ajustes (datos de la boda, equipo, apariencia, calendario, cerrar sesión).
                headerRight: () => <IconButton icon="settings-outline" label="Ajustes" color={c.text} onPress={() => router.push('/ajustes')} />,
                headerRightContainerStyle: { paddingRight: 8 },
              }),
        }}
      />
      <Tabs.Screen name="proveedores" options={{ title: 'Proveedores', tabBarIcon: icon('briefcase-outline') }} />
      <Tabs.Screen name="invitados" options={{ title: 'Invitados', tabBarIcon: icon('people-outline') }} />
      <Tabs.Screen name="tareas" options={{ title: 'Tareas', tabBarIcon: icon('checkbox-outline') }} />
    </Tabs>
  );
}
