import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

const MOVED: Record<string, Href> = {
  boda: '/ajustes/boda',
  equipo: '/ajustes/equipo',
  calendario: '/ajustes/calendario',
};

/**
 * Los links viejos de "Más" (/mas/boda, /mas/equipo…) llevan a su lugar nuevo en Ajustes. Mesas, cronograma
 * y música todavía no están hechas: van a Ajustes.
 */
export default function OldMasPage() {
  const { rest } = useLocalSearchParams<{ rest: string[] }>();
  const first = Array.isArray(rest) ? rest[0] : rest;
  return <Redirect href={MOVED[first ?? ''] ?? '/ajustes'} />;
}
