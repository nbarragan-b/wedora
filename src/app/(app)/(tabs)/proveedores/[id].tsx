import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';

import { useCategories } from '@/features/categories';
import {
  useDeleteVendor,
  useMarkPaid,
  useVendorFiles,
  useVendorItems,
  useVendorPayments,
  useVendors,
  vendorFileUrl,
  type VendorWithBalance,
} from '@/features/vendors';
import type { Payment, PaymentKind } from '@/lib/database.types';
import { formatShortDate, isOverdue, todayISO } from '@/lib/dates';
import { label, PAYMENT_KINDS, vendorStatus } from '@/lib/labels';
import { formatMoney, vatLine } from '@/lib/money';
import { quoteExpired } from '@/lib/quotes';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Empty, ErrorText, Row, SectionTitle, Screen, SkeletonList, Text } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { Money } from '@/ui/Money';
import { Stars } from '@/ui/Stars';

export default function Proveedor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const w = useWedding();
  // Sale de la caché de la lista: se dibuja al instante y después se actualiza.
  const vendorsQ = useVendors(w.id);
  const v = vendorsQ.data?.find((x) => x.id === id);
  const category = useCategories(w.id).data?.find((c) => c.category_id === v?.category_id);
  const paymentsQ = useVendorPayments(w.id, id);
  const markPaid = useMarkPaid(w);
  const remove = useDeleteVendor(w.id);

  if (!v) {
    return <Screen>{vendorsQ.isPending ? <SkeletonList count={3} height={120} /> : <Empty text="Proveedor no encontrado." />}</Screen>;
  }
  const status = vendorStatus(v);
  // En orden de tiempo: lo pagado por la fecha en que se pagó, lo pendiente por cuándo vence.
  const when = (p: Payment) => p.paid_at ?? p.due_date ?? '9999';
  const payments = [...(paymentsQ.data ?? [])].sort((a, b) => when(a).localeCompare(when(b)));

  const newPayment = (mode: 'paid' | 'scheduled', kind?: PaymentKind) =>
    router.push({ pathname: '/proveedores/pago', params: { vendorId: v.id, mode, ...(kind ? { kind } : {}) } });

  const onDelete = async () => {
    const n = payments.length;
    const what = v.kind === 'own' ? 'el gasto' : 'el proveedor';
    const message = n ? `Se borran ${what} “${v.name}” y ${n === 1 ? 'su pago' : `sus ${n} pagos`}.` : `Se borra ${what} “${v.name}”.`;
    if (await confirm(v.kind === 'own' ? 'Eliminar gasto' : 'Eliminar proveedor', message)) {
      await remove.mutateAsync(v.id);
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: v.name }} />
      <Row style={{ flexWrap: 'wrap' }}>
        {status ? <Badge text={status.label} tone={status.tone} /> : null}
        {v.kind === 'own' ? <Badge text="Lo resolvemos nosotros" tone="muted" /> : null}
        {category ? <Badge text={category.name} /> : null}
        {quoteExpired(v) ? <Badge text="Presupuesto vencido" tone="accent" /> : null}
      </Row>

      <MoneyCard v={v} />
      <Button title="Registrar pago" onPress={() => newPayment('paid', payments.length ? undefined : 'deposit')} />
      <Button title="Agendar próximo pago" variant="secondary" onPress={() => newPayment('scheduled')} />

      <SectionTitle title="Pagos" />
      <ErrorText error={paymentsQ.error ?? markPaid.error} />
      {paymentsQ.isPending ? (
        <SkeletonList count={2} height={72} />
      ) : payments.length ? (
        payments.map((p) => (
          <PaymentRow key={p.id} p={p} v={v} onToggle={() => markPaid.mutate({ payment: p, paidAt: p.paid_at ? null : todayISO() })} />
        ))
      ) : (
        <Card>
          <Text style={{ fontWeight: '600' }}>Todavía no registraron pagos</Text>
          <Text variant="small" tone="muted">
            Empezá por la seña. Después agendá las cuotas y el saldo con sus fechas.
          </Text>
          <Button title="Registrar la seña" variant="secondary" onPress={() => newPayment('paid', 'deposit')} />
        </Card>
      )}

      {v.kind === 'own' ? null : <QuoteCard v={v} weddingId={w.id} />}

      {v.kind === 'own' ? null : (
        <>
          <SectionTitle title="Contacto" />
          {v.contact_name ? <Text>{v.contact_name}</Text> : null}
          {v.phone ? <Button title={`Llamar ${v.phone}`} variant="link" onPress={() => Linking.openURL(`tel:${v.phone}`)} /> : null}
          {v.email ? <Button title={v.email} variant="link" onPress={() => Linking.openURL(`mailto:${v.email}`)} /> : null}
          {v.instagram ? <Text tone="muted">Instagram: {v.instagram}</Text> : null}
          {v.website ? <Button title="Abrir web" variant="link" onPress={() => Linking.openURL(v.website!)} /> : null}
          {!v.contact_name && !v.phone && !v.email && !v.instagram && !v.website ? (
            <Text tone="muted">Sin datos de contacto.</Text>
          ) : null}
        </>
      )}
      {v.notes ? <Text>{v.notes}</Text> : null}

      <Button
        title={v.kind === 'own' ? 'Editar gasto' : 'Editar proveedor'}
        variant="secondary"
        onPress={() => router.push({ pathname: '/proveedores/form', params: { id: v.id } })}
      />
      <Button title="Eliminar" variant="link" onPress={onDelete} />
    </Screen>
  );
}

/** Cuánto resta pagar, en grande; total con IVA y pagado debajo. Sin precio, pide cargarlo. Tocar un monto muestra el equivalente. */
function MoneyCard({ v }: { v: VendorWithBalance }) {
  if (v.total_amount == null) {
    return (
      <Card>
        <Text variant="heading">Falta cargar el precio</Text>
        <Text variant="small" tone="muted">
          Con el precio, la app calcula cuánto resta pagar.
        </Text>
        <Button title="Cargar el precio" onPress={() => router.push({ pathname: '/proveedores/form', params: { id: v.id } })} />
      </Card>
    );
  }
  const remaining = v.balance?.remaining ?? Number(v.total_amount);
  return (
    <Card>
      <Text variant="label" tone="muted">
        Resta pagar
      </Text>
      <Money
        amount={remaining}
        currency={v.currency}
        cents
        label="Resta pagar"
        variant="big"
        tone={remaining > 0 ? 'accent' : 'good'}
        containerStyle={{ alignSelf: 'flex-start' }}
      />
      <Row style={{ justifyContent: 'space-between' }}>
        <Text tone="muted">Total con IVA</Text>
        <Money amount={v.total_amount} currency={v.currency} cents />
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text tone="muted">Pagado</Text>
        <Money amount={v.balance?.paid ?? 0} currency={v.currency} cents />
      </Row>
      {v.price_basis === 'per_person' && v.unit_price != null ? (
        <Text variant="small" tone="muted">
          Por persona: {formatMoney(v.unit_price, v.currency, { cents: true })} × {v.priced_guests} personas (
          {v.guest_basis === 'confirmed' ? 'confirmadas' : 'previstas'})
        </Text>
      ) : null}
      <Text variant="small" tone="muted">
        {v.vat_mode === 'plus'
          ? `Precio cotizado: ${vatLine(Number(v.quoted_amount), Number(v.vat_rate), v.currency)}`
          : v.vat_mode === 'included'
            ? 'El precio ya incluye IVA.'
            : 'No cobra IVA.'}
      </Text>
    </Card>
  );
}

/** Lo que dice el presupuesto: qué incluye, cuánto les gustó, hasta cuándo vale, la seña que piden y el adjunto. */
function QuoteCard({ v, weddingId }: { v: VendorWithBalance; weddingId: string }) {
  const items = (useVendorItems(weddingId).data ?? []).filter((i) => i.vendor_id === v.id);
  const files = (useVendorFiles(weddingId).data ?? []).filter((f) => f.vendor_id === v.id);
  if (!items.length && !files.length && v.rating == null && !v.quote_valid_until && !v.deposit_required) return null;
  return (
    <Card>
      <Text variant="heading">El presupuesto</Text>
      {v.rating != null ? (
        <Row>
          <Text tone="muted">Nos gustó</Text>
          <Stars value={v.rating} />
        </Row>
      ) : null}
      {v.quote_valid_until ? (
        <Text tone={quoteExpired(v) ? 'accent' : 'muted'}>
          {quoteExpired(v) ? 'Venció el' : 'Válido hasta el'} {formatShortDate(v.quote_valid_until)}
        </Text>
      ) : null}
      {v.deposit_required ? <Text tone="muted">Seña: {v.deposit_required}</Text> : null}
      {items.map((i) => (
        <Row key={i.id} accessible accessibilityLabel={`${i.label}: ${i.included ? 'incluye' : 'no incluye'}`}>
          <Text tone={i.included ? 'good' : 'accent'} style={{ width: 18, fontWeight: '700' }}>
            {i.included ? '✓' : '✗'}
          </Text>
          <Text style={{ flex: 1 }}>{i.label}</Text>
        </Row>
      ))}
      {files.map((f) => (
        <Button key={f.id} title={`Ver ${f.name}`} variant="link" style={{ alignItems: 'flex-start' }} onPress={async () => Linking.openURL(await vendorFileUrl(f))} />
      ))}
    </Card>
  );
}

/** Un pago: tipo, monto y cuándo. El tipo de cambio de cada pago se guarda, pero acá no se muestra. */
function PaymentRow({ p, v, onToggle }: { p: Payment; v: VendorWithBalance; onToggle: () => void }) {
  const late = !p.paid_at && isOverdue(p.due_date);
  const open = () => router.push({ pathname: '/proveedores/pago', params: { vendorId: v.id, id: p.id } });
  return (
    <Card onPress={open}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: '600' }}>{label(PAYMENT_KINDS, p.kind)}</Text>
          <Text variant="small" tone={late ? 'accent' : 'muted'}>
            {p.paid_at
              ? `Pagado el ${formatShortDate(p.paid_at)}`
              : p.due_date
                ? `${late ? 'Vencido · ' : 'Vence '}${formatShortDate(p.due_date)}`
                : 'Sin fecha'}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Money amount={p.amount} currency={v.currency} cents style={{ fontWeight: '700' }} trigger="longpress" onPress={open} />
          <Button title={p.paid_at ? 'Desmarcar' : 'Marcar pagado'} variant={p.paid_at ? 'link' : 'secondary'} onPress={onToggle} />
        </View>
      </Row>
    </Card>
  );
}
