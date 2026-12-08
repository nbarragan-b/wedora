import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useCategories, useReorderCategories } from '@/features/categories';
import { useFx } from '@/features/exchange';
import { usePayments, useVendors, type VendorWithBalance } from '@/features/vendors';
import type { CategoryStatus, Payment, Wedding } from '@/lib/database.types';
import { formatShortDate, isOverdue } from '@/lib/dates';
import { CATEGORY_STATE, categoryState, vendorStatus } from '@/lib/labels';
import { quoteExpired } from '@/lib/quotes';
import { currenciesOf, totalsByCurrency } from '@/lib/totals';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Choice, Empty, ErrorText, HeaderButton, Row, SectionTitle, Screen, SkeletonList, Text } from '@/ui/components';
import { Money, MoneyLines, MoneySummary, totalLines } from '@/ui/Money';
import { useColors } from '@/ui/theme';
import { useMoneyView } from '@/ui/useMoneyView';

type Tab = 'categories' | 'vendors' | 'budget';
type Filter = 'all' | 'quoting' | 'hired' | 'discarded';

export default function Proveedores() {
  const w = useWedding();
  // ?vista=presupuesto abre directo el presupuesto (desde el Inicio).
  const { vista } = useLocalSearchParams<{ vista?: string }>();
  const [tab, setTab] = useState<Tab>(vista === 'presupuesto' ? 'budget' : vista === 'rubros' ? 'categories' : 'vendors');

  return (
    <Screen>
      {/* "Agregar" siempre en el mismo lugar (el header), aunque la lista esté vacía o filtrada. */}
      <Stack.Screen
        options={{
          headerRight: () =>
            tab === 'categories' ? (
              <HeaderButton title="Agregar rubro" onPress={() => router.push('/proveedores/rubro')} />
            ) : (
              <HeaderButton title="Agregar proveedor" onPress={() => router.push('/proveedores/form')} />
            ),
        }}
      />
      <Choice
        value={tab}
        onChange={setTab}
        options={[
          { value: 'categories', label: 'Rubros' },
          { value: 'vendors', label: 'Proveedores' },
          { value: 'budget', label: 'Presupuesto' },
        ]}
      />
      {tab === 'categories' ? (
        <Categories w={w} />
      ) : tab === 'budget' ? (
        <Budget w={w} />
      ) : (
        <Vendors w={w} onShowCategories={() => setTab('categories')} />
      )}
    </Screen>
  );
}

function Categories({ w }: { w: Wedding }) {
  const q = useCategories(w.id);
  const reorder = useReorderCategories(w.id);
  const vendors = useVendors(w.id).data ?? [];
  const payments = usePayments(w.id).data ?? [];
  const list = q.data ?? [];

  const move = (i: number, step: -1 | 1) => {
    const next = [...list];
    [next[i], next[i + step]] = [next[i + step], next[i]];
    reorder.mutate(next);
  };

  return (
    <>
      <Text variant="small" tone="muted">
        Marcá qué rubros les hacen falta. Los que falten sin nadie contratado aparecen en el Inicio.
      </Text>
      <ErrorText error={q.error ?? reorder.error} />
      {list.map((c, i) => (
        <CategoryRow
          key={c.category_id}
          c={c}
          w={w}
          vendors={vendors.filter((v) => v.category_id === c.category_id)}
          payments={payments}
          onUp={i > 0 ? () => move(i, -1) : undefined}
          onDown={i < list.length - 1 ? () => move(i, 1) : undefined}
        />
      ))}
      {q.isPending ? <SkeletonList count={4} height={96} /> : !list.length ? <Empty text="Todavía no hay rubros." /> : null}
    </>
  );
}

function CategoryRow({
  c,
  w,
  vendors,
  payments,
  onUp,
  onDown,
}: {
  c: CategoryStatus;
  w: Wedding;
  vendors: VendorWithBalance[];
  payments: Payment[];
  onUp?: () => void;
  onDown?: () => void;
}) {
  const state = CATEGORY_STATE[categoryState(c)];
  const open = () => router.push({ pathname: '/proveedores/rubro', params: { id: c.category_id } });
  // Lo comprometido, una línea por moneda. Para avisar si se pasa del estimado, se compara convertido.
  const totals = totalsByCurrency(vendors, payments);
  const committed = currenciesOf(totals, w.currency).map((cur) => ({ amount: totals.committed[cur] ?? 0, currency: cur }));
  const over = c.committed != null && c.budget_estimate != null && c.committed > c.budget_estimate;
  return (
    <Card onPress={open}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontWeight: '600' }}>{c.name}</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            <Badge text={state.label} tone={state.tone} />
            {c.vendor_count ? (
              <Text variant="small" tone="muted">
                {c.vendor_count === 1 ? '1 proveedor' : `${c.vendor_count} proveedores`}
              </Text>
            ) : null}
          </Row>
          {c.budget_estimate != null ? (
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
              <Text variant="small" tone="muted">
                Estimado con IVA
              </Text>
              <MoneyLines lines={[{ amount: Number(c.budget_estimate), currency: w.currency }]} tone="muted" onPress={open} />
            </Row>
          ) : null}
          {committed.length ? (
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
              <Text variant="small" tone={over ? 'accent' : 'muted'}>
                Comprometido
              </Text>
              <MoneyLines lines={committed} tone={over ? 'accent' : 'muted'} onPress={open} />
            </Row>
          ) : null}
        </View>
        <View>
          <MoveButton icon="chevron-up" label={`Subir ${c.name}`} onPress={onUp} />
          <MoveButton icon="chevron-down" label={`Bajar ${c.name}`} onPress={onDown} />
        </View>
      </Row>
    </Card>
  );
}

function MoveButton({ icon, label, onPress }: { icon: 'chevron-up' | 'chevron-down'; label: string; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={6}
      style={{ padding: 6, opacity: onPress ? 1 : 0.25 }}>
      <Ionicons name={icon} size={20} color={c.text} />
    </Pressable>
  );
}

/** Totales con el selector de vista y, debajo, cada rubro con lo que tiene estimado, comprometido y por pagar. */
function Budget({ w }: { w: Wedding }) {
  const vendorsQ = useVendors(w.id);
  const paymentsQ = usePayments(w.id);
  const categories = useCategories(w.id).data ?? [];
  const fx = useFx(w);
  const [saved] = useMoneyView();
  if (vendorsQ.isPending || paymentsQ.isPending) return <SkeletonList count={3} height={96} />;

  const vendors = vendorsQ.data ?? [];
  const payments = paymentsQ.data ?? [];
  // La misma vista que los totales: si todo está en una moneda, separado.
  const view = currenciesOf(totalsByCurrency(vendors, payments), w.currency).length > 1 ? saved : 'separate';
  const rows = [
    ...categories.map((c) => ({ key: c.category_id, c, list: vendors.filter((v) => v.category_id === c.category_id) })),
    { key: 'none', c: null, list: vendors.filter((v) => !v.category_id) },
  ].filter((r) => (r.c?.budget_estimate != null) || r.list.some((v) => v.stage === 'hired'));

  return (
    <>
      <ErrorText error={vendorsQ.error ?? paymentsQ.error} />
      <MoneySummary w={w} vendors={vendors} payments={payments} />
      <SectionTitle title="Por rubro" />
      {rows.length ? (
        rows.map(({ key, c, list }) => {
          const committed = totalLines(list, payments, 'committed', view, fx.rate, w.currency);
          const pending = totalLines(list, payments, 'pending', view, fx.rate, w.currency);
          const over = !!c && c.committed != null && c.budget_estimate != null && c.committed > c.budget_estimate;
          return (
            <Card key={key}>
              <Text style={{ fontWeight: '600' }}>{c?.name ?? 'Sin rubro'}</Text>
              {c?.budget_estimate != null ? (
                <BudgetLine label="Estimado" lines={[{ amount: Number(c.budget_estimate), currency: w.currency }]} />
              ) : null}
              <BudgetLine label="Comprometido" lines={committed} tone={over ? 'accent' : undefined} />
              <BudgetLine label="Por pagar" lines={pending} />
              {over ? (
                <Text variant="small" tone="accent">
                  Se pasa del estimado.
                </Text>
              ) : null}
            </Card>
          );
        })
      ) : (
        <Empty text="Todavía no hay nada contratado ni estimados por rubro." />
      )}
    </>
  );
}

function BudgetLine({ label, lines, tone }: { label: string; lines: { amount: number; currency: Wedding['currency'] }[] | null; tone?: 'accent' }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <Text variant="small" tone={tone ?? 'muted'}>
        {label}
      </Text>
      {lines == null ? (
        <Text variant="small" tone="warn">
          Falta el tipo de cambio
        </Text>
      ) : lines.length ? (
        <MoneyLines lines={lines} tone={tone} />
      ) : (
        <Text variant="small" tone="muted">
          —
        </Text>
      )}
    </Row>
  );
}

function Vendors({ w, onShowCategories }: { w: Wedding; onShowCategories: () => void }) {
  const vendorsQ = useVendors(w.id);
  const categories = useCategories(w.id).data ?? [];
  const [filter, setFilter] = useState<Filter>('all');

  const vendors = (vendorsQ.data ?? []).filter((v) => filter === 'all' || v.stage === filter);
  const missing = categories.filter((c) => c.missing);
  const groups = [
    ...categories.map((c) => ({ key: c.category_id, name: c.name, list: vendors.filter((v) => v.category_id === c.category_id) })),
    { key: 'none', name: 'Sin rubro', list: vendors.filter((v) => !v.category_id) },
  ].filter((g) => g.list.length);
  // "Comparar" en cada rubro con dos o más presupuestos cotizando (aunque el filtro oculte alguno).
  const quotingIn = (categoryId: string) =>
    (vendorsQ.data ?? []).filter((v) => v.category_id === categoryId && v.stage === 'quoting').length;

  return (
    <>
      {missing.length ? (
        <Card onPress={onShowCategories}>
          <Text style={{ fontWeight: '600' }}>Falta contratar</Text>
          <Text tone="muted">{missing.map((m) => m.name).join(', ')}</Text>
        </Card>
      ) : null}

      <Choice
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'quoting', label: 'Cotizando' },
          { value: 'hired', label: 'Contratados' },
          { value: 'discarded', label: 'Descartados' },
        ]}
      />
      <ErrorText error={vendorsQ.error} />

      {vendorsQ.isPending ? (
        <SkeletonList count={3} height={88} />
      ) : groups.length ? (
        groups.map((g) => (
          <View key={g.key} style={{ gap: 8 }}>
            <SectionTitle
              title={g.name}
              right={
                g.key !== 'none' && quotingIn(g.key) >= 2 ? (
                  <Button
                    title="Comparar"
                    variant="secondary"
                    style={{ minHeight: 34 }}
                    onPress={() => router.push({ pathname: '/proveedores/comparar', params: { categoryId: g.key } })}
                  />
                ) : undefined
              }
            />
            {g.list.map((v) => (
              <VendorCard key={v.id} v={v} />
            ))}
          </View>
        ))
      ) : (
        <Empty
          text={
            vendorsQ.data?.length
              ? 'No hay proveedores con este filtro.'
              : 'Todavía no hay proveedores. Tocá “Agregar proveedor” para cargar el primero.'
          }
        />
      )}
    </>
  );
}

function VendorCard({ v }: { v: VendorWithBalance }) {
  const status = vendorStatus(v);
  const remaining = v.balance?.remaining;
  const next = v.balance?.next_due_date;
  const open = () => router.push({ pathname: '/proveedores/[id]', params: { id: v.id } });
  return (
    <Card onPress={open}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontWeight: '600' }}>{v.name}</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {status ? <Badge text={status.label} tone={status.tone} /> : null}
            {v.kind === 'own' ? <Badge text="Lo resolvemos nosotros" tone="muted" /> : null}
            {quoteExpired(v) ? <Badge text="Presupuesto vencido" tone="accent" /> : null}
          </Row>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Money amount={v.total_amount} currency={v.currency} style={{ fontWeight: '700' }} trigger="longpress" onPress={open} />
          {v.vat_mode === 'plus' && v.total_amount != null ? (
            <Text variant="small" tone="muted" style={{ fontSize: 12 }}>
              IVA incluido en el total
            </Text>
          ) : null}
          {v.stage === 'hired' && remaining ? (
            <Row style={{ gap: 4 }}>
              <Text variant="small" tone="muted">
                Resta
              </Text>
              <Money amount={remaining} currency={v.currency} variant="small" tone="muted" trigger="longpress" onPress={open} />
            </Row>
          ) : null}
        </View>
      </Row>
      {next ? (
        <Text variant="small" tone={isOverdue(next) ? 'accent' : 'muted'}>
          Próximo pago: {formatShortDate(next)}
          {isOverdue(next) ? ' (vencido)' : ''}
        </Text>
      ) : null}
    </Card>
  );
}
