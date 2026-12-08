import { router } from 'expo-router';
import { View } from 'react-native';

import { guestStats, useHouseholds } from '@/features/guests';
import { useTasks } from '@/features/tasks';
import { useCategories, useUpcomingPayments, useVendors } from '@/features/vendors';
import { daysUntil, formatLongDate, formatShortDate, isOverdue } from '@/lib/dates';
import { TASK_STAGES } from '@/lib/labels';
import { formatMoney, toWeddingCurrency } from '@/lib/money';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Card, Empty, Meter, Row, SectionTitle, Screen, Stat, Text } from '@/ui/components';
import { useColors } from '@/ui/theme';

export default function Resumen() {
  const w = useWedding();
  const c = useColors();
  const tasks = useTasks(w.id).data ?? [];
  const vendors = useVendors(w.id).data ?? [];
  const categories = useCategories(w.id).data ?? [];
  const upcoming = useUpcomingPayments(w.id).data ?? [];
  const households = useHouseholds(w.id).data ?? [];

  const days = daysUntil(w.wedding_date);
  const done = tasks.filter((t) => t.done_at).length;
  const guests = guestStats(households);

  // Comprometido = proveedores contratados, en la moneda de la boda.
  let committed = 0, paid = 0, missingRate = false;
  for (const v of vendors) {
    if (v.stage !== 'hired') continue;
    const total = toWeddingCurrency(v.total_amount, v.currency, w);
    const p = toWeddingCurrency(v.balance?.paid ?? 0, v.currency, w);
    if (total == null || p == null) {
      if (v.total_amount != null) missingRate = true;
      continue;
    }
    committed += total;
    paid += p;
  }
  const budget = Number(w.budget_total ?? 0);
  const missing = categories.filter((cat) => cat.missing);
  const nextTasks = tasks
    .filter((t) => !t.done_at)
    .sort(
      (a, b) =>
        (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') ||
        TASK_STAGES.findIndex((s) => s.value === a.stage) - TASK_STAGES.findIndex((s) => s.value === b.stage),
    )
    .slice(0, 5);

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Text variant="title">
          {w.partner_a_name}
          {w.partner_b_name ? ` & ${w.partner_b_name}` : ''}
        </Text>
        <Text tone="muted">
          {w.wedding_date ? formatLongDate(w.wedding_date) : 'Fecha a definir'}
          {w.venue ? ` · ${w.venue}` : ''}
        </Text>
        {days != null && days >= 0 ? (
          <Text variant="big" tone="primary">
            {days === 0 ? '¡Es hoy!' : `Faltan ${days} días`}
          </Text>
        ) : null}
      </View>

      <Row style={{ flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <Stat label="Tareas hechas" value={`${done} de ${tasks.length}`} />
        <Stat
          label="Invitados"
          value={`${guests.coming}${w.expected_guests ? ` de ${w.expected_guests}` : ''}`}
          hint={`${guests.yes} ${guests.yes === 1 ? 'confirmado' : 'confirmados'}`}
        />
        <Stat
          label="Comprometido"
          value={formatMoney(committed, w.currency)}
          hint={budget ? `de ${formatMoney(budget, w.currency)}` : 'Definí el total en Más › Datos'}
          tone={budget && committed > budget ? 'accent' : undefined}
        />
        <Stat label="Por pagar" value={formatMoney(committed - paid, w.currency)} hint={`pagado ${formatMoney(paid, w.currency)}`} />
      </Row>
      {budget ? (
        <Meter
          parts={[
            { value: (paid / budget) * 100, color: c.good },
            { value: ((committed - paid) / budget) * 100, color: c.muted },
          ]}
        />
      ) : null}
      {missingRate ? (
        <Text tone="warn" variant="small">
          Hay montos en otra moneda: cargá el tipo de cambio en Más › Datos de la boda para sumarlos.
        </Text>
      ) : null}

      {missing.length ? (
        <Card>
          <Text variant="heading">Qué falta contratar</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {missing.map((m) => (
              <Badge key={m.category_id} text={m.name} tone="accent" />
            ))}
          </Row>
        </Card>
      ) : null}

      <SectionTitle title="Próximos pagos" />
      {upcoming.length ? (
        upcoming.slice(0, 5).map((p) => (
          <Card
            key={p.id}
            onPress={() => router.push({ pathname: '/proveedores/[id]', params: { id: p.vendor_id } })}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600' }}>{p.vendor?.name ?? 'Proveedor'}</Text>
                <Text variant="small" tone={isOverdue(p.due_date) ? 'accent' : 'muted'}>
                  {p.due_date ? `${isOverdue(p.due_date) ? 'Vencido · ' : ''}${formatShortDate(p.due_date)}` : 'Sin fecha'}
                </Text>
              </View>
              <Text style={{ fontWeight: '700' }}>{formatMoney(p.amount, p.vendor?.currency ?? w.currency)}</Text>
            </Row>
          </Card>
        ))
      ) : (
        <Empty text="No hay pagos pendientes cargados." />
      )}

      <SectionTitle title="Lo que viene" />
      {nextTasks.length ? (
        nextTasks.map((t) => (
          <Card key={t.id} onPress={() => router.push({ pathname: '/tareas/form', params: { id: t.id } })}>
            <Text style={{ fontWeight: '600' }}>{t.title}</Text>
            <Text variant="small" tone={isOverdue(t.due_date) ? 'accent' : 'muted'}>
              {TASK_STAGES.find((s) => s.value === t.stage)?.label}
              {t.due_date ? ` · ${formatShortDate(t.due_date)}` : ''}
            </Text>
          </Card>
        ))
      ) : (
        <Empty text="No quedan tareas pendientes." />
      )}
    </Screen>
  );
}
