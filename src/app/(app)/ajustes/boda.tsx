import { useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable } from 'react-native';

import { useLatestRate } from '@/features/exchange';
import { useUpdateWedding } from '@/features/weddings';
import type { Currency, FxMode, FxSide, Wedding } from '@/lib/database.types';
import { formatShortDate } from '@/lib/dates';
import { pickRate } from '@/lib/fx';
import { amountToInput, formatRate, parseAmount } from '@/lib/money';
import { ConflictError } from '@/lib/supabase';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, ConflictNotice, ErrorText, Field, Screen, SectionTitle, Text } from '@/ui/components';
import { DateField, dateOrNull } from '@/ui/DateField';
import { useConflictReload } from '@/ui/useConflictReload';

export default function DatosBodaScreen() {
  const w = useWedding();
  const qc = useQueryClient();
  const { key, conflict, onConflict } = useConflictReload(() => qc.refetchQueries({ queryKey: ['weddings'] }));
  return <DatosBoda key={key} w={w} conflict={conflict} onConflict={onConflict} />;
}

function DatosBoda({ w, conflict, onConflict }: { w: Wedding; conflict: boolean; onConflict: () => void }) {
  const update = useUpdateWedding(w.id);
  const [version] = useState(w.updated_at);
  const [a, setA] = useState(w.partner_a_name);
  const [b, setB] = useState(w.partner_b_name ?? '');
  const [date, setDate] = useState(w.wedding_date ?? '');
  const [venue, setVenue] = useState(w.venue ?? '');
  const [deadline, setDeadline] = useState(w.rsvp_deadline ?? '');
  const [quotaA, setQuotaA] = useState(w.guest_quota_a != null ? String(w.guest_quota_a) : '');
  const [quotaB, setQuotaB] = useState(w.guest_quota_b != null ? String(w.guest_quota_b) : '');
  const [guests, setGuests] = useState(w.expected_guests != null ? String(w.expected_guests) : '');
  const [budget, setBudget] = useState(amountToInput(w.budget_total));
  const [currency, setCurrency] = useState<Currency>(w.currency);
  const [rate, setRate] = useState(amountToInput(w.usd_rate));
  const [fxMode, setFxMode] = useState<FxMode>(w.fx_mode);
  const [fxSide, setFxSide] = useState<FxSide>(w.fx_side);
  const [fxEbrou, setFxEbrou] = useState(w.fx_ebrou);
  const latest = useLatestRate().data;
  const rateError = rate && parseAmount(rate) == null ? 'Tipo de cambio inválido' : null;

  const submit = async () => {
    try {
      await update.mutateAsync({
        updated_at: version,
        partner_a_name: a.trim(),
        partner_b_name: b.trim() || null,
        wedding_date: dateOrNull(date),
        venue: venue.trim() || null,
        expected_guests: guests ? Number(guests) : null,
        rsvp_deadline: dateOrNull(deadline),
        guest_quota_a: quotaA ? Number(quotaA) : null,
        guest_quota_b: quotaB ? Number(quotaB) : null,
        budget_total: budget ? parseAmount(budget) : null,
        currency,
        usd_rate: rate ? parseAmount(rate) : null,
        fx_mode: fxMode,
        fx_side: fxSide,
        fx_ebrou: fxEbrou,
      });
      router.back();
    } catch (e) {
      if (e instanceof ConflictError) onConflict();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Datos de la boda' }} />
      <ConflictNotice show={conflict} />
      <Field label="Nombre 1" value={a} onChangeText={setA} />
      <Field label="Nombre 2" value={b} onChangeText={setB} />
      <DateField label="Fecha" value={date} onChange={setDate} />
      <Field label="Lugar" value={venue} onChangeText={setVenue} />
      <Field label="Invitados previstos" value={guests} onChangeText={(t) => setGuests(t.replace(/\D/g, ''))} keyboardType="number-pad" />
      <Field
        label={`Cupo de invitados de ${a.trim() || 'Nombre 1'} (opcional)`}
        value={quotaA}
        onChangeText={(t) => setQuotaA(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
      />
      <Field
        label={`Cupo de invitados de ${b.trim() || 'Nombre 2'} (opcional)`}
        value={quotaB}
        onChangeText={(t) => setQuotaB(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
      />
      <Text variant="small" tone="muted">
        Si los cargan, en Invitados se ve cuántos lleva cada uno y avisa al pasarse. Las invitaciones de “Ambos” no
        cuentan para ningún cupo.
      </Text>
      <DateField label="Fecha límite para confirmar asistencia" value={deadline} onChange={setDeadline} />
      <Text variant="small" tone="muted">
        Después de esa fecha el link de confirmación queda solo para ver. Ustedes pueden seguir cambiando todo desde la app.
      </Text>
      <Choice
        label="Moneda del presupuesto"
        value={currency}
        onChange={setCurrency}
        options={[
          { value: 'USD', label: 'Dólares' },
          { value: 'UYU', label: 'Pesos' },
        ]}
      />
      <Field label="Presupuesto total, con IVA" value={budget} onChangeText={setBudget} keyboardType="decimal-pad" />

      <SectionTitle title="Tipo de cambio" />
      <Text variant="small" tone="muted">
        Se usa para sumar en una sola moneda lo que se paga en pesos y lo que se paga en dólares. Cada pago queda con
        el tipo de cambio del día en que se pagó; lo que falta pagar se calcula con el de hoy.
      </Text>
      <Choice
        value={fxMode}
        onChange={setFxMode}
        options={[
          { value: 'auto', label: 'Automático (BROU)' },
          { value: 'manual', label: 'Manual' },
        ]}
      />
      {fxMode === 'auto' ? (
        <>
          <Choice
            label="¿Cuál usan?"
            value={fxSide}
            onChange={setFxSide}
            options={[
              { value: 'sell', label: 'Venta' },
              { value: 'buy', label: 'Compra' },
            ]}
          />
          <Text variant="small" tone="muted">
            Venta es lo que te cobra el banco por cada dólar que le comprás; compra, lo que te paga por cada dólar que le
            vendés. Si van a pagar en dólares con pesos, usen venta.
          </Text>
          <Choice
            value={fxEbrou ? 'ebrou' : 'counter'}
            onChange={(v) => setFxEbrou(v === 'ebrou')}
            options={[
              { value: 'counter', label: 'Ventanilla' },
              { value: 'ebrou', label: 'eBROU' },
            ]}
          />
          {latest ? (
            <Text>
              Hoy: {formatRate(pickRate(latest, { fx_side: fxSide, fx_ebrou: fxEbrou }))} por dólar
              <Text tone="muted">
                {' '}
                · {latest.source === 'BROU' ? 'BROU' : 'BCU (no había dato del BROU)'}, del {formatShortDate(latest.date)}
              </Text>
            </Text>
          ) : (
            <Text tone="warn" variant="small">
              Todavía no hay cotización guardada. Mientras tanto se usa el tipo de cambio manual, si cargaron uno.
            </Text>
          )}
          {fxEbrou && latest && latest[fxSide === 'buy' ? 'ebrou_buy' : 'ebrou_sell'] == null ? (
            <Text variant="small" tone="muted">
              No hay cotización eBROU: se usa la de ventanilla.
            </Text>
          ) : null}
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://datosuruguay.com/dolar')}>
            <Text variant="small" tone="primary" style={{ textDecorationLine: 'underline' }}>
              Datos de datosUruguay.com
            </Text>
          </Pressable>
        </>
      ) : (
        <Field
          label="Tipo de cambio (pesos por dólar)"
          value={rate}
          onChangeText={setRate}
          keyboardType="decimal-pad"
          placeholder="40,50"
          error={rateError}
        />
      )}
      <ErrorText error={update.error} />
      <Button title="Guardar" onPress={submit} loading={update.isPending} disabled={!a.trim() || !!rateError} />
    </Screen>
  );
}
