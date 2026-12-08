import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { useUpdateWedding } from '@/features/weddings';
import type { Currency } from '@/lib/database.types';
import { parseAmount } from '@/lib/money';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, ErrorText, Field, Screen, Text } from '@/ui/components';
import { DateField, dateOrNull } from '@/ui/DateField';

export default function DatosBoda() {
  const w = useWedding();
  const update = useUpdateWedding(w.id);
  const [a, setA] = useState(w.partner_a_name);
  const [b, setB] = useState(w.partner_b_name ?? '');
  const [date, setDate] = useState(w.wedding_date ?? '');
  const [venue, setVenue] = useState(w.venue ?? '');
  const [guests, setGuests] = useState(w.expected_guests != null ? String(w.expected_guests) : '');
  const [budget, setBudget] = useState(w.budget_total != null ? String(w.budget_total) : '');
  const [currency, setCurrency] = useState<Currency>(w.currency);
  const [rate, setRate] = useState(w.usd_rate != null ? String(w.usd_rate) : '');

  const submit = async () => {
    await update.mutateAsync({
      partner_a_name: a.trim(),
      partner_b_name: b.trim() || null,
      wedding_date: dateOrNull(date),
      venue: venue.trim() || null,
      expected_guests: guests ? Number(guests) : null,
      budget_total: budget ? parseAmount(budget) : null,
      currency,
      usd_rate: rate ? parseAmount(rate) : null,
    });
    router.back();
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Datos de la boda' }} />
      <Field label="Nombre 1" value={a} onChangeText={setA} />
      <Field label="Nombre 2" value={b} onChangeText={setB} />
      <DateField label="Fecha" value={date} onChange={setDate} />
      <Field label="Lugar" value={venue} onChangeText={setVenue} />
      <Field label="Invitados previstos" value={guests} onChangeText={(t) => setGuests(t.replace(/\D/g, ''))} keyboardType="number-pad" />
      <Choice
        label="Moneda del presupuesto"
        value={currency}
        onChange={setCurrency}
        options={[
          { value: 'USD', label: 'Dólares' },
          { value: 'UYU', label: 'Pesos' },
        ]}
      />
      <Field label="Presupuesto total" value={budget} onChangeText={setBudget} keyboardType="decimal-pad" />
      <Field label="Tipo de cambio (pesos por dólar)" value={rate} onChangeText={setRate} keyboardType="decimal-pad" placeholder="40" />
      <Text variant="small" tone="muted">
        Se usa para sumar en una sola moneda los proveedores que cobran en pesos y los que cobran en dólares.
      </Text>
      <ErrorText error={update.error} />
      <Button title="Guardar" onPress={submit} loading={update.isPending} disabled={!a.trim()} />
    </Screen>
  );
}
