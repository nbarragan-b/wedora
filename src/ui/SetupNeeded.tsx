import { Screen, Text } from './components';

/** Se muestra si falta el .env con los datos de Supabase. */
export function SetupNeeded() {
  return (
    <Screen edges={['top', 'bottom']}>
      <Text variant="title">Falta configurar Supabase</Text>
      <Text>
        Copiá .env.example a .env y completá EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_KEY. Después
        reiniciá con: npx expo start --clear
      </Text>
    </Screen>
  );
}
