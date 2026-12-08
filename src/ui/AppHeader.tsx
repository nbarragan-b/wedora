import { Ionicons } from '@expo/vector-icons';
import type { NativeStackHeaderProps, NativeStackNavigationOptions } from 'expo-router';
import type { BottomTabHeaderProps } from 'expo-router/js-tabs';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from './components';
import { MAX_WIDTH, space, useColors, useIsDesktop } from './theme';

export { useIsDesktop } from './theme';

/**
 * Encabezado de escritorio: título y botón ("Agregar…") con el mismo ancho máximo que el contenido, no de
 * borde a borde. En el teléfono se usa el encabezado nativo.
 */
export function AppHeader({
  title,
  back,
  right,
}: {
  title: string;
  back?: { label?: string; onPress: () => void };
  right?: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.bg, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <View
        style={{
          width: '100%',
          maxWidth: MAX_WIDTH,
          alignSelf: 'center',
          paddingHorizontal: space.md,
          minHeight: 64,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
        }}>
        {back ? (
          <Pressable
            accessibilityRole="link"
            // Las pestañas son un grupo ("(tabs)"): ahí, solo "Volver".
            accessibilityLabel={back.label && !back.label.startsWith('(') ? `Volver a ${back.label}` : 'Volver'}
            onPress={back.onPress}
            hitSlop={8}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.6 : 1, marginLeft: -6 })}>
            <Ionicons name="chevron-back" size={26} color={c.primary} />
          </Pressable>
        ) : null}
        <Text role="heading" aria-level={1} variant="heading" numberOfLines={1} style={{ flex: 1 }}>
          {title}
        </Text>
        {right}
      </View>
    </View>
  );
}

const titleOf = (options: { title?: string }, routeName: string) => options.title ?? routeName;

/** Opciones de los Stack: flecha sola en el teléfono; en escritorio, el encabezado alineado. */
export function useStackOptions(): NativeStackNavigationOptions {
  const desktop = useIsDesktop();
  return {
    headerBackButtonDisplayMode: 'minimal',
    ...(desktop
      ? {
          header: ({ options, route, back, navigation }: NativeStackHeaderProps) => (
            <AppHeader
              title={titleOf(options, route.name)}
              back={back ? { label: back.title, onPress: () => navigation.goBack() } : undefined}
              right={options.headerRight?.({ canGoBack: !!back, tintColor: undefined })}
            />
          ),
        }
      : {}),
  };
}

/** Lo mismo para el encabezado de una pestaña (el Inicio). */
export function tabHeader({ options, route }: BottomTabHeaderProps) {
  return <AppHeader title={titleOf(options, route.name)} right={options.headerRight?.({ canGoBack: false })} />;
}
