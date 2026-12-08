import { Alert, Platform } from 'react-native';

/** Pide confirmación. En web Alert no muestra botones, así que usa window.confirm. */
export function confirm(title: string, message: string, okLabel = 'Eliminar'): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`));
  }
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
      { text: okLabel, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}
