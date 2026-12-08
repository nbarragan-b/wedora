import { Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Share } from 'react-native';

import { calendarUrls, useCalendarToken, useRegenerateCalendarToken } from '@/features/calendar';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Card, Empty, ErrorText, Screen, SectionTitle, SkeletonList, Text } from '@/ui/components';
import { confirm } from '@/ui/confirm';

/** Suscribirse al feed de vencimientos desde el calendario del teléfono o de Google. */
export default function Calendario() {
  const w = useWedding();
  const q = useCalendarToken(w.id);
  const regenerate = useRegenerateCalendarToken(w.id);
  const [copied, setCopied] = useState(false);
  const urls = q.data ? calendarUrls(q.data) : null;

  const copy = async () => {
    if (!urls) return;
    if (Platform.OS === 'web') {
      await navigator.clipboard?.writeText(urls.webcal);
      setCopied(true);
    } else {
      await Share.share({ message: urls.webcal });
    }
  };

  const onRegenerate = async () => {
    const ok = await confirm(
      'Regenerar el link',
      'Se crea un link nuevo y el anterior deja de funcionar. Donde ya estés suscripto, vas a tener que suscribirte de nuevo.',
      'Regenerar',
    );
    if (ok) {
      setCopied(false);
      regenerate.mutate();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Agregar a mi calendario' }} />
      <Text>
        El día de la boda, los pagos pendientes y las tareas con fecha límite aparecen en el calendario de tu teléfono o
        de Google, sin abrir la app. Lo que se paga o se hace deja de aparecer.
      </Text>
      <ErrorText error={q.error ?? regenerate.error} />
      {urls ? (
        <>
          <Card>
            <Text variant="small" tone="muted">
              Tu link (es solo tuyo, no lo compartas)
            </Text>
            <Text selectable style={{ fontSize: 14 }}>
              {urls.webcal}
            </Text>
          </Card>
          {Platform.OS === 'web' ? null : (
            <Button title="Abrir en el calendario" onPress={() => Linking.openURL(urls.webcal)} />
          )}
          <Button title={copied ? 'Copiado' : 'Copiar link'} variant="secondary" onPress={copy} />
        </>
      ) : (
        q.isPending ? <SkeletonList count={1} height={96} /> : <Empty text="No se pudo obtener el link." />
      )}

      <SectionTitle title="iPhone" />
      <Text>
        Ajustes › Calendario › Cuentas › Agregar cuenta › Otra › Calendario suscrito. Pegá el link y tocá Siguiente.
      </Text>
      <SectionTitle title="Google Calendar" />
      <Text>
        En calendar.google.com, desde la computadora: Otros calendarios › + › Desde URL. Pegá el link y tocá Agregar
        calendario. Si no lo acepta, cambiá “webcal://” por “https://”.
      </Text>
      <Text variant="small" tone="warn">
        Google puede tardar varias horas en mostrar los cambios.
      </Text>

      <SectionTitle title="Regenerar el link" />
      <Text variant="small" tone="muted">
        Si lo compartiste sin querer, generá uno nuevo: el anterior deja de funcionar.
      </Text>
      <Button title="Regenerar el link" variant="link" onPress={onRegenerate} loading={regenerate.isPending} />
    </Screen>
  );
}
