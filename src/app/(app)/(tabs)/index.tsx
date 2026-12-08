import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useCategories, useSetCategoryNeed } from '@/features/categories';
import { guestStats, useHouseholds, type HouseholdWithGuests } from '@/features/guests';
import { useTasks } from '@/features/tasks';
import { usePayments, useVendors } from '@/features/vendors';
import { useInvitations, useMembers } from '@/features/weddings';
import { daysUntil, formatLongDate, formatShortDate, isOverdue } from '@/lib/dates';
import { TASK_STAGES } from '@/lib/labels';
import type { CategoryStatus, Wedding } from '@/lib/database.types';
import { normalizeName } from '@/lib/text';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Empty, ErrorText, Row, SectionTitle, Screen, SkeletonList, Stat, Text } from '@/ui/components';
import { Money, MoneySummary } from '@/ui/Money';
import { useColors } from '@/ui/theme';

export default function Inicio() {
  const w = useWedding();
  const tasksQ = useTasks(w.id);
  const tasks = tasksQ.data ?? [];
  const vendorsQ = useVendors(w.id);
  const vendors = vendorsQ.data ?? [];
  const categoriesQ = useCategories(w.id);
  const categories = categoriesQ.data ?? [];
  const paymentsQ = usePayments(w.id);
  // Próximos pagos: de la misma caché que el detalle de cada proveedor, así se actualizan juntos.
  const vendorsById = new Map(vendors.map((v) => [v.id, v]));
  const upcoming = (paymentsQ.data ?? [])
    .filter((p) => !p.paid_at && vendorsById.get(p.vendor_id)?.stage !== 'discarded')
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
    .slice(0, 5);
  const openVendor = (id: string) => router.push({ pathname: '/proveedores/[id]', params: { id } }, { withAnchor: true });
  const householdsQ = useHouseholds(w.id);
  const households = householdsQ.data ?? [];

  const days = daysUntil(w.wedding_date);
  const done = tasks.filter((t) => t.done_at).length;
  const guests = guestStats(households);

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

      {categoriesQ.isSuccess && householdsQ.isSuccess ? (
        <FirstSteps w={w} categories={categories} households={households} />
      ) : null}

      <Row style={{ flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <Stat label="Tareas hechas" value={`${done} de ${tasks.length}`} />
        <Stat
          label="Invitados"
          value={`${guests.coming}${w.expected_guests ? ` de ${w.expected_guests}` : ''}`}
          hint={`${guests.yes} ${guests.yes === 1 ? 'confirmado' : 'confirmados'}`}
        />
      </Row>
      {vendorsQ.isPending || paymentsQ.isPending ? (
        <SkeletonList count={1} height={120} />
      ) : (
        <MoneySummary w={w} vendors={vendors} payments={paymentsQ.data ?? []} />
      )}

      {missing.length ? <MissingCategories w={w} missing={missing} /> : null}

      <SectionTitle title="Próximos pagos" />
      {paymentsQ.isPending || vendorsQ.isPending ? (
        <SkeletonList count={2} height={72} />
      ) : upcoming.length ? (
        upcoming.map((p) => (
          <Card key={p.id} onPress={() => openVendor(p.vendor_id)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600' }}>{vendorsById.get(p.vendor_id)?.name ?? 'Proveedor'}</Text>
                <Text variant="small" tone={isOverdue(p.due_date) ? 'accent' : 'muted'}>
                  {p.due_date ? `${isOverdue(p.due_date) ? 'Vencido · ' : ''}${formatShortDate(p.due_date)}` : 'Sin fecha'}
                </Text>
              </View>
              <Money
                amount={p.amount}
                currency={vendorsById.get(p.vendor_id)?.currency ?? w.currency}
                cents
                style={{ fontWeight: '700' }}
                trigger="longpress"
                onPress={() => openVendor(p.vendor_id)}
              />
            </Row>
          </Card>
        ))
      ) : (
        <Empty text="No hay pagos pendientes cargados." />
      )}

      <SectionTitle title="Lo que viene" />
      {tasksQ.isPending ? (
        <SkeletonList count={3} height={64} />
      ) : nextTasks.length ? (
        nextTasks.map((t) => (
          <Card key={t.id} onPress={() => router.push({ pathname: '/tareas/form', params: { id: t.id } }, { withAnchor: true })}>
            <Text style={{ fontWeight: '600' }}>{t.title}</Text>
            <Text variant="small" tone={isOverdue(t.due_date) ? 'accent' : 'muted'}>
              {TASK_STAGES.find((s) => s.value === t.stage)?.label}
              {t.due_date ? ` · ${formatShortDate(t.due_date)}` : ''}
            </Text>
          </Card>
        ))
      ) : tasks.length ? (
        <Empty text="No quedan tareas pendientes." />
      ) : (
        // Arrancan sin tareas: las agregan desde las sugerencias de cada etapa.
        <Card>
          <Text tone="muted">Todavía no agregaron tareas.</Text>
          <Button
            title="Mirá las sugerencias para esta etapa"
            variant="link"
            style={{ alignSelf: 'flex-start' }}
            onPress={() => router.navigate('/tareas')}
          />
        </Card>
      )}
    </Screen>
  );
}

/** Cada rubro que falta se toca y ofrece: agregar proveedor, resolverlo ustedes o sacarlo de la lista. */
function MissingCategories({ w, missing }: { w: Wedding; missing: CategoryStatus[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const setNeed = useSetCategoryNeed(w.id);
  return (
    <Card>
      <Text variant="heading">Qué falta contratar</Text>
      <Text variant="small" tone="muted">
        Tocá un rubro para resolverlo.
      </Text>
      {missing.map((m) => {
        const expanded = open === m.category_id;
        return (
          <View key={m.category_id} style={{ gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              aria-expanded={expanded}
              onPress={() => setOpen(expanded ? null : m.category_id)}>
              <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
                <Text style={{ fontWeight: '600' }}>{m.name}</Text>
                <Badge text={m.quoting_count ? 'Cotizando' : 'Falta'} tone={m.quoting_count ? 'warn' : 'accent'} />
              </Row>
            </Pressable>
            {expanded ? (
              <View style={{ gap: 8, paddingBottom: 8 }}>
                {m.quoting_count >= 2 ? (
                  <Button
                    title="Comparar presupuestos"
                    onPress={() =>
                      router.push({ pathname: '/proveedores/comparar', params: { categoryId: m.category_id } }, { withAnchor: true })
                    }
                  />
                ) : null}
                <Button
                  title="Agregar proveedor"
                  variant={m.quoting_count >= 2 ? 'secondary' : 'primary'}
                  onPress={() =>
                    router.push({ pathname: '/proveedores/form', params: { categoryId: m.category_id } }, { withAnchor: true })
                  }
                />
                <Button
                  title="Lo resolvemos nosotros"
                  variant="secondary"
                  onPress={() =>
                    router.push(
                      { pathname: '/proveedores/form', params: { categoryId: m.category_id, kind: 'own' } },
                      { withAnchor: true },
                    )
                  }
                />
                <Button
                  title="No lo necesitamos"
                  variant="link"
                  loading={setNeed.isPending}
                  onPress={() => setNeed.mutate({ id: m.category_id, need: 'not_needed' }, { onSuccess: () => setOpen(null) })}
                />
              </View>
            ) : null}
          </View>
        );
      })}
      <ErrorText error={setNeed.error} />
    </Card>
  );
}

/** Lo básico para arrancar. Se calcula solo y desaparece cuando está todo hecho. */
function FirstSteps({ w, categories, households }: { w: Wedding; categories: CategoryStatus[]; households: HouseholdWithGuests[] }) {
  const c = useColors();
  const members = useMembers(w.id).data;
  const invitations = useInvitations(w.id).data;
  if (!members || !invitations) return null;

  const invited = (role: 'couple' | 'planner') =>
    members.filter((m) => m.role === role).length > (role === 'couple' ? 1 : 0) || invitations.some((i) => i.role === role);
  const venue = categories.find((cat) => normalizeName(cat.name).startsWith('salon'));
  const steps: { label: string; done: boolean; href: Href }[] = [
    { label: 'Cargar la fecha', done: !!w.wedding_date, href: '/ajustes/boda' },
    { label: 'Cargar el presupuesto', done: w.budget_total != null, href: '/ajustes/boda' },
    { label: 'Invitar a tu pareja', done: invited('couple'), href: '/ajustes/equipo' },
    { label: 'Invitar a la planner', done: invited('planner'), href: '/ajustes/equipo' },
    {
      label: 'Resolver el salón',
      done: venue ? venue.resolved || venue.need === 'not_needed' : !!w.venue,
      href: venue ? { pathname: '/proveedores/form', params: { categoryId: venue.category_id } } : '/proveedores',
    },
    { label: 'Cargar los primeros invitados', done: households.length > 0, href: '/invitados/familia' },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="heading">Primeros pasos</Text>
        <Text tone="muted">
          {done} de {steps.length}
        </Text>
      </Row>
      {steps.map((s) => (
        <Pressable
          key={s.label}
          accessibilityRole="button"
          aria-checked={s.done}
          aria-disabled={s.done}
          disabled={s.done}
          onPress={() => router.push(s.href, { withAnchor: true })}>
          <Row style={{ paddingVertical: 6 }}>
            <Ionicons name={s.done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={s.done ? c.good : c.muted} aria-hidden />
            <Text
              tone={s.done ? 'muted' : undefined}
              style={{ flex: 1, textDecorationLine: s.done ? 'line-through' : 'none', fontWeight: s.done ? '400' : '600' }}>
              {s.label}
            </Text>
            {s.done ? null : <Ionicons name="chevron-forward" size={18} color={c.muted} aria-hidden />}
          </Row>
        </Pressable>
      ))}
    </Card>
  );
}
