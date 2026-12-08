import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useDeletePayment, useSavePayment, useVendorPayments, useVendors, type VendorWithBalance } from '@/features/vendors';
import type { Payment, PaymentKind, Wedding } from '@/lib/database.types';
import { dateOrNull, todayISO } from '@/lib/dates';
import { label, PAYMENT_KINDS } from '@/lib/labels';
import { amountToInput, formatMoney, parseAmount, quickPayments } from '@/lib/money';
import { ConflictError } from '@/lib/supabase';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, ConflictNotice, Disclosure, Empty, ErrorText, Field, Row, Screen, SkeletonList, Text } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { DateField } from '@/ui/DateField';
import { useConflictReload } from '@/ui/useConflictReload';

type Mode = 'paid' | 'scheduled';

/**
 * Registrar un pago (ya pagado, hoy por defecto), agendar el próximo (pendiente, con fecha) o editar uno.
 * Desde el detalle llega con ?mode=paid|scheduled y, para la seña, ?kind=deposit.
 */
export default function PaymentFormScreen() {
  const params = useLocalSearchParams<{ vendorId: string; id?: string; mode?: string; kind?: string }>();
  const { vendorId, id } = params;
  const w = useWedding();
  const vendor = useVendors(w.id).data?.find((v) => v.id === vendorId);
  const paymentsQ = useVendorPayments(w.id, vendorId);
  const existing = paymentsQ.data?.find((p) => p.id === id);
  const { key, conflict, onConflict } = useConflictReload(() => paymentsQ.refetch());

  if (!vendor || !paymentsQ.data || (id && !existing)) {
    return <Screen>{paymentsQ.isPending ? <SkeletonList count={4} height={64} /> : <Empty text="Pago no encontrado." />}</Screen>;
  }
  const others = paymentsQ.data.filter((p) => p.id !== id);
  return (
    <PaymentForm
      key={key}
      w={w}
      vendor={vendor}
      existing={existing}
      others={others}
      mode={params.mode === 'scheduled' ? 'scheduled' : 'paid'}
      kind={(PAYMENT_KINDS.find((k) => k.value === params.kind)?.value ?? (others.length ? 'installment' : 'deposit')) as PaymentKind}
      conflict={conflict}
      onConflict={onConflict}
    />
  );
}

function PaymentForm({
  w,
  vendor,
  existing,
  others,
  mode,
  kind: initialKind,
  conflict,
  onConflict,
}: {
  w: Wedding;
  vendor: VendorWithBalance;
  existing?: Payment;
  others: Payment[];
  mode: Mode;
  kind: PaymentKind;
  conflict: boolean;
  onConflict: () => void;
}) {
  const id = existing?.id;
  const save = useSavePayment(w, vendor.id);
  const remove = useDeletePayment(w);
  const [version] = useState(existing?.updated_at);

  const [kind, setKind] = useState<PaymentKind>(existing?.kind ?? initialKind);
  const [amount, setAmount] = useState(amountToInput(existing?.amount));
  const [due, setDue] = useState(existing?.due_date ?? '');
  const [state, setState] = useState<'pending' | 'paid'>(
    existing ? (existing.paid_at ? 'paid' : 'pending') : mode === 'scheduled' ? 'pending' : 'paid',
  );
  const [paidAt, setPaidAt] = useState(existing?.paid_at ?? todayISO());
  const [fx, setFx] = useState(amountToInput(existing?.fx_rate));
  const [method, setMethod] = useState(existing?.method ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');

  const value = parseAmount(amount);
  // Botones rápidos sobre el total con IVA. El cálculo se muestra mientras el monto sea ese.
  const [quickCalc, setQuickCalc] = useState<{ value: number; text: string } | null>(null);
  const total = vendor.total_amount != null ? Number(vendor.total_amount) : null;
  const quick = total != null ? quickPayments(total, others) : null;
  const money = (n: number) => formatMoney(n, vendor.currency, { cents: true });
  const pick = (n: number, text: string) => {
    setAmount(amountToInput(n));
    setQuickCalc({ value: n, text });
  };
  // Solo si el proveedor cobra en otra moneda que la del presupuesto, y plegado en "Avanzado".
  const needsFx = vendor.currency !== w.currency;
  const [advanced, setAdvanced] = useState(false);
  const fxValue = parseAmount(fx);
  const fxError = fx && fxValue == null ? 'Tipo de cambio inválido' : null;
  // Aviso (no bloquea): todos los pagos juntos no deberían pasarse del costo total.
  const sum = others.reduce((acc, p) => acc + Number(p.amount), 0) + (value ?? 0);
  const overTotal = vendor.total_amount != null && value != null && sum > Number(vendor.total_amount);
  // Agendar es para algo que vence: la fecha es obligatoria.
  const needsDue = !existing && mode === 'scheduled' && state === 'pending' && !dateOrNull(due);

  const submit = async () => {
    try {
      await save.mutateAsync({
        id,
        updated_at: version,
        kind,
        amount: value!,
        due_date: dateOrNull(due),
        paid_at: state === 'paid' ? dateOrNull(paidAt) ?? todayISO() : null,
        // Vacío: la base guarda la cotización del día del pago.
        fx_rate: state === 'paid' && needsFx && fx ? fxValue : null,
        method: method.trim() || null,
        notes: notes.trim() || null,
      });
      router.back();
    } catch (e) {
      if (e instanceof ConflictError) onConflict();
    }
  };

  const onDelete = async () => {
    if (!existing) return;
    const what = `${label(PAYMENT_KINDS, existing.kind).toLowerCase()} de ${formatMoney(existing.amount, vendor.currency)}`;
    if (await confirm('Eliminar pago', `Se borra el pago (${what}) de ${vendor.name}.`)) {
      await remove.mutateAsync(existing.id);
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen
        options={{ title: id ? 'Editar pago' : mode === 'scheduled' ? 'Agendar pago' : kind === 'deposit' ? 'Registrar la seña' : 'Registrar pago' }}
      />
      <Text tone="muted">{vendor.name}</Text>
      <ConflictNotice show={conflict} />
      <Choice label="Tipo" value={kind} onChange={setKind} options={PAYMENT_KINDS} />
      <Field
        label={`Monto (${vendor.currency === 'UYU' ? 'pesos' : 'dólares'})`}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={amount && value == null ? 'Monto inválido' : null}
      />
      {quick && total ? (
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          <Button
            title="30%"
            variant="secondary"
            style={{ minHeight: 38 }}
            onPress={() => pick(quick.pct30, `30% del total con IVA (${money(total)}) = ${money(quick.pct30)}`)}
          />
          <Button
            title="50%"
            variant="secondary"
            style={{ minHeight: 38 }}
            onPress={() => pick(quick.pct50, `50% del total con IVA (${money(total)}) = ${money(quick.pct50)}`)}
          />
          <Button
            title="Saldo restante"
            variant="secondary"
            style={{ minHeight: 38 }}
            disabled={quick.remaining <= 0}
            onPress={() =>
              pick(
                quick.remaining,
                [
                  `Total con IVA ${money(total)}`,
                  quick.paid ? `− pagado ${money(quick.paid)}` : null,
                  quick.pending ? `− pendientes ${money(quick.pending)}` : null,
                  `= ${money(quick.remaining)}`,
                ]
                  .filter(Boolean)
                  .join(' '),
              )
            }
          />
        </Row>
      ) : null}
      {quickCalc && value === quickCalc.value ? (
        <Text variant="small" tone="muted">
          {quickCalc.text}
        </Text>
      ) : null}
      {overTotal ? (
        <Text variant="small" tone="warn">
          Con este pago, los pagos suman {formatMoney(sum, vendor.currency)} y el costo total es{' '}
          {formatMoney(vendor.total_amount, vendor.currency)}. Revisá los montos o el costo del proveedor.
        </Text>
      ) : null}
      <Choice
        label="Estado"
        value={state}
        onChange={setState}
        options={[
          { value: 'pending', label: 'Pendiente' },
          { value: 'paid', label: 'Pagado' },
        ]}
      />
      {state === 'pending' ? <DateField label="Vence" value={due} onChange={setDue} /> : null}
      {state === 'paid' ? <DateField label="Fecha de pago" value={paidAt} onChange={setPaidAt} /> : null}
      <Field label="Forma de pago" value={method} onChangeText={setMethod} placeholder="Transferencia, efectivo…" />
      <Field label="Notas" value={notes} onChangeText={setNotes} multiline />
      {state === 'paid' && needsFx ? (
        <Disclosure title="Avanzado" open={advanced || !!fxError} onToggle={() => setAdvanced(!advanced)}>
          <Field
            label="Tipo de cambio de este pago (pesos por dólar)"
            value={fx}
            onChangeText={setFx}
            keyboardType="decimal-pad"
            placeholder="Se completa solo"
            error={fxError}
          />
          <Text variant="small" tone="muted">
            Si lo dejás vacío, se guarda la cotización del día del pago. Sirve para ver los totales convertidos con lo que
            de verdad pagaron.
          </Text>
        </Disclosure>
      ) : null}
      <ErrorText error={save.error ?? remove.error} />
      {needsDue ? (
        <Text variant="small" tone="muted">
          Elegí la fecha en que vence.
        </Text>
      ) : null}
      <Button title="Guardar" onPress={submit} loading={save.isPending} disabled={!value || !!fxError || needsDue} />
      {id ? <Button title="Eliminar pago" variant="link" onPress={onDelete} /> : null}
    </Screen>
  );
}
