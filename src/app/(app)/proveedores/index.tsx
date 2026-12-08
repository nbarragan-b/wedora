import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useCategories, useVendors, type VendorWithBalance } from '@/features/vendors';
import { formatShortDate, isOverdue } from '@/lib/dates';
import { VENDOR_STATUS } from '@/lib/labels';
import { formatMoney } from '@/lib/money';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Choice, Empty, ErrorText, Row, SectionTitle, Screen, Text } from '@/ui/components';

type Filter = 'all' | 'quoting' | 'hired' | 'discarded';

export default function Proveedores() {
  const w = useWedding();
  const vendorsQ = useVendors(w.id);
  const categories = useCategories(w.id).data ?? [];
  const [filter, setFilter] = useState<Filter>('all');

  const vendors = (vendorsQ.data ?? []).filter((v) => filter === 'all' || v.stage === filter);
  const missing = categories.filter((c) => c.missing);
  const groups = [
    ...categories.map((c) => ({ key: c.category_id, name: c.name, list: vendors.filter((v) => v.category_id === c.category_id) })),
    { key: 'none', name: 'Sin rubro', list: vendors.filter((v) => !v.category_id) },
  ].filter((g) => g.list.length);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="title">Proveedores</Text>
        <Button title="Agregar" onPress={() => router.push('/proveedores/form')} />
      </Row>

      {missing.length ? (
        <Card>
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

      {groups.length ? (
        groups.map((g) => (
          <View key={g.key} style={{ gap: 8 }}>
            <SectionTitle title={g.name} />
            {g.list.map((v) => (
              <VendorCard key={v.id} v={v} />
            ))}
          </View>
        ))
      ) : (
        <Empty text={vendorsQ.isPending ? 'Cargando…' : 'Todavía no hay proveedores con este filtro.'} />
      )}
    </Screen>
  );
}

function VendorCard({ v }: { v: VendorWithBalance }) {
  const status = VENDOR_STATUS[v.balance?.status ?? 'quoting'];
  const remaining = v.balance?.remaining;
  const next = v.balance?.next_due_date;
  return (
    <Card onPress={() => router.push({ pathname: '/proveedores/[id]', params: { id: v.id } })}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontWeight: '600' }}>{v.name}</Text>
          <Badge text={status.label} tone={status.tone} />
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontWeight: '700' }}>{formatMoney(v.total_amount, v.currency)}</Text>
          {v.stage === 'hired' && remaining != null ? (
            <Text variant="small" tone="muted">
              {remaining > 0 ? `Resta ${formatMoney(remaining, v.currency)}` : 'Pagado'}
            </Text>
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
