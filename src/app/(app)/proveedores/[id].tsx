import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';

import { useCategories, useDeleteVendor, useMarkPaid, usePayments, useVendors } from '@/features/vendors';
import { formatShortDate, isOverdue, todayISO } from '@/lib/dates';
import { label, PAYMENT_KINDS, VENDOR_STATUS } from '@/lib/labels';
import { formatMoney } from '@/lib/money';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Empty, ErrorText, Row, SectionTitle, Screen, Stat, Text } from '@/ui/components';
import { confirm } from '@/ui/confirm';

export default function Proveedor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const w = useWedding();
  const v = useVendors(w.id).data?.find((x) => x.id === id);
  const category = useCategories(w.id).data?.find((c) => c.category_id === v?.category_id);
  const paymentsQ = usePayments(id);
  const markPaid = useMarkPaid(w.id, id);
  const remove = useDeleteVendor(w.id);

  if (!v) return <Screen><Empty text="Proveedor no encontrado." /></Screen>;
  const status = VENDOR_STATUS[v.balance?.status ?? 'quoting'];
  const payments = paymentsQ.data ?? [];

  const onDelete = async () => {
    if (await confirm('Eliminar proveedor', `Se borran ${v.name} y sus pagos.`)) {
      await remove.mutateAsync(v.id);
      router.back();
    }
  };

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: v.name }} />
      <Row style={{ flexWrap: 'wrap' }}>
        <Badge text={status.label} tone={status.tone} />
        {category ? <Badge text={category.name} /> : null}
      </Row>

      <Row style={{ flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <Stat label="Total" value={formatMoney(v.total_amount, v.currency)} />
        <Stat label="Pagado" value={formatMoney(v.balance?.paid ?? 0, v.currency)} />
        <Stat
          label="Resta"
          value={formatMoney(v.balance?.remaining ?? null, v.currency)}
          tone={v.balance?.remaining ? 'accent' : 'good'}
        />
      </Row>

      <SectionTitle
        title="Pagos"
        right={
          <Button
            title="Agregar pago"
            variant="link"
            onPress={() => router.push({ pathname: '/proveedores/pago', params: { vendorId: v.id } })}
          />
        }
      />
      <ErrorText error={paymentsQ.error ?? markPaid.error} />
      {payments.length ? (
        payments.map((p) => {
          const late = !p.paid_at && isOverdue(p.due_date);
          return (
            <Card
              key={p.id}
              onPress={() => router.push({ pathname: '/proveedores/pago', params: { vendorId: v.id, id: p.id } })}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '600' }}>
                    {label(PAYMENT_KINDS, p.kind)} · {formatMoney(p.amount, v.currency)}
                  </Text>
                  <Text variant="small" tone={late ? 'accent' : 'muted'}>
                    {p.paid_at
                      ? `Pagado el ${formatShortDate(p.paid_at)}`
                      : p.due_date
                        ? `${late ? 'Vencido · ' : 'Vence '}${formatShortDate(p.due_date)}`
                        : 'Sin fecha'}
                  </Text>
                </View>
                <Button
                  title={p.paid_at ? 'Desmarcar' : 'Marcar pagado'}
                  variant={p.paid_at ? 'link' : 'secondary'}
                  onPress={() => markPaid.mutate({ payment: p, paidAt: p.paid_at ? null : todayISO() })}
                />
              </Row>
            </Card>
          );
        })
      ) : (
        <Empty text="Cargá la seña, las cuotas y el saldo con sus fechas: así ves cuánto falta y qué vence." />
      )}

      <SectionTitle title="Contacto" />
      {v.contact_name ? <Text>{v.contact_name}</Text> : null}
      {v.phone ? <Button title={`Llamar ${v.phone}`} variant="link" onPress={() => Linking.openURL(`tel:${v.phone}`)} /> : null}
      {v.email ? <Button title={v.email} variant="link" onPress={() => Linking.openURL(`mailto:${v.email}`)} /> : null}
      {v.instagram ? <Text tone="muted">Instagram: {v.instagram}</Text> : null}
      {v.website ? <Button title="Abrir web" variant="link" onPress={() => Linking.openURL(v.website!)} /> : null}
      {v.notes ? <Text>{v.notes}</Text> : null}

      <Button
        title="Editar proveedor"
        variant="secondary"
        onPress={() => router.push({ pathname: '/proveedores/form', params: { id: v.id } })}
      />
      <Button title="Eliminar" variant="link" onPress={onDelete} />
    </Screen>
  );
}
