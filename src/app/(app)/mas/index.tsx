import { Redirect } from 'expo-router';

/** "Más" pasó a ser Ajustes: el link viejo lleva ahí. */
export default function OldMas() {
  return <Redirect href="/ajustes" />;
}
