import * as DocumentPicker from 'expo-document-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { useCategories } from '@/features/categories';
import { guestStats, useHouseholds } from '@/features/guests';
import type { PickedFile } from '@/features/pickedFile';
import {
  useDeleteVendorFile,
  useSaveVendor,
  useVendorFiles,
  useVendorItems,
  useVendorPayments,
  useVendors,
  vendorFileUrl,
  type VendorWithBalance,
} from '@/features/vendors';
import type { Currency, GuestBasis, PriceBasis, VatMode, VendorFile, VendorKind, VendorStage, Wedding } from '@/lib/database.types';
import { dateOrNull, todayISO } from '@/lib/dates';
import { VAT_MODES, VENDOR_STAGES } from '@/lib/labels';
import { amountToInput, formatMoney, parseAmount, quickPayments, vatLine, withVat } from '@/lib/money';
import { ConflictError } from '@/lib/supabase';
import { useWedding } from '@/providers/WeddingProvider';
import { CategoryPicker } from '@/ui/CategoryPicker';
import {
  Button,
  Choice,
  ConflictNotice,
  Empty,
  ErrorText,
  Field,
  IconButton,
  Row,
  SectionTitle,
  Screen,
  SkeletonList,
  Text,
} from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { DateField } from '@/ui/DateField';
import { newItem, QuoteItemsEditor, type EditableItem } from '@/ui/QuoteItemsEditor';
import { StarsInput } from '@/ui/Stars';
import { useConflictReload } from '@/ui/useConflictReload';

/**
 * Proveedor o gasto propio ("Lo resolvemos nosotros": la bebida comprada en la frontera).
 * Desde "Qué falta" llega con el rubro elegido (?categoryId=) y, para el gasto propio, ?kind=own.
 */
export default function VendorFormScreen() {
  const params = useLocalSearchParams<{ id?: string; categoryId?: string; kind?: string }>();
  const w = useWedding();
  const vendorsQ = useVendors(w.id);
  const itemsQ = useVendorItems(w.id);
  const existing = vendorsQ.data?.find((v) => v.id === params.id);
  const { key, conflict, onConflict } = useConflictReload(() => Promise.all([vendorsQ.refetch(), itemsQ.refetch()]));

  if (params.id && (!existing || itemsQ.isPending)) {
    return (
      <Screen>
        {vendorsQ.isPending || itemsQ.isPending ? <SkeletonList count={4} height={64} /> : <Empty text="Proveedor no encontrado." />}
      </Screen>
    );
  }
  return (
    <VendorForm
      key={key}
      w={w}
      existing={existing}
      items={(itemsQ.data ?? []).filter((i) => i.vendor_id === params.id).map((i) => newItem(i.label, i.included))}
      categoryId={params.categoryId}
      kind={existing?.kind ?? (params.kind === 'own' ? 'own' : 'vendor')}
      conflict={conflict}
      onConflict={onConflict}
    />
  );
}

function VendorForm({
  w,
  existing,
  items: initialItems,
  categoryId: initialCategory,
  kind,
  conflict,
  onConflict,
}: {
  w: Wedding;
  existing?: VendorWithBalance;
  items: EditableItem[];
  categoryId?: string;
  kind: VendorKind;
  conflict: boolean;
  onConflict: () => void;
}) {
  const id = existing?.id;
  const own = kind === 'own';
  const save = useSaveVendor(w);
  // La versión que se está editando: si al guardar ya no es la última, otro lo cambió.
  const [version] = useState(existing?.updated_at);
  const payments = useVendorPayments(w.id, id ?? '').data ?? [];
  // Con pagos cargados, la moneda queda fija (la base también lo impide).
  const hasPayments = !!id && payments.length > 0;
  // La seña es un único pago de tipo seña: si ya hay uno, se edita ese.
  const existingDeposit = payments.find((p) => p.kind === 'deposit' && p.paid_at) ?? payments.find((p) => p.kind === 'deposit');
  const categories = useCategories(w.id).data ?? [];
  const guests = guestStats(useHouseholds(w.id).data ?? []);

  const [name, setName] = useState(existing?.name ?? '');
  const [categoryId, setCategoryId] = useState(existing?.category_id ?? initialCategory ?? '');
  const [stage, setStage] = useState<VendorStage>(existing?.stage ?? 'quoting');
  const [basis, setBasis] = useState<PriceBasis>(existing?.price_basis ?? 'total');
  // Precio tal como lo pasó el proveedor; el total con IVA lo calcula la base.
  const [amount, setAmount] = useState(amountToInput(existing?.price_basis === 'total' ? (existing?.quoted_amount ?? existing?.total_amount) : null));
  const [unit, setUnit] = useState(amountToInput(existing?.unit_price));
  const [guestBasis, setGuestBasis] = useState<GuestBasis>(existing?.guest_basis ?? 'expected');
  const [vatMode, setVatMode] = useState<VatMode>(existing?.vat_mode ?? 'included');
  const [vatRate, setVatRate] = useState(String(Number(existing?.vat_rate ?? 22)));
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? w.currency);
  const [contact, setContact] = useState(existing?.contact_name ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [instagram, setInstagram] = useState(existing?.instagram ?? '');
  const [website, setWebsite] = useState(existing?.website ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [depositPaid, setDepositPaid] = useState<'yes' | 'no'>(existingDeposit?.paid_at ? 'yes' : 'no');
  const [depositAmount, setDepositAmount] = useState(amountToInput(existingDeposit?.amount));
  const [depositDate, setDepositDate] = useState(existingDeposit?.paid_at ?? todayISO());
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [validUntil, setValidUntil] = useState(existing?.quote_valid_until ?? '');
  const [depositRequired, setDepositRequired] = useState(existing?.deposit_required ?? '');
  const [items, setItems] = useState(initialItems);
  // Solo se guarda la lista si la tocaron: así no se pisa lo que cargó otro en el medio.
  const [itemsTouched, setItemsTouched] = useState(false);
  const [files, setFiles] = useState<PickedFile[]>([]);

  const perPerson = !own && basis === 'per_person';
  const people = guestBasis === 'confirmed' ? guests.yes : w.expected_guests;
  const unitValue = parseAmount(unit);
  // Por persona: precio × personas (como lo calcula la base). En centavos, para no perder ninguno.
  const quoted = perPerson
    ? unitValue != null && people != null
      ? (Math.round(unitValue * 100) * people) / 100
      : null
    : parseAmount(amount);
  const amountError = !perPerson && amount && parseAmount(amount) == null ? 'Monto inválido' : null;
  const unitError = perPerson && unit && unitValue == null ? 'Monto inválido' : null;
  const hired = own || stage === 'hired';
  // Si lo contrataron, el precio es obligatorio: sin él no se sabe cuánto resta pagar.
  const priceMissing = hired && (perPerson ? unitValue == null : quoted == null);
  const total = quoted != null ? withVat(quoted, vatMode, Number(vatRate)).total : null;
  const withDeposit = !own && stage === 'hired' && depositPaid === 'yes';
  const deposit = parseAmount(depositAmount);
  const depositError = withDeposit && depositAmount && deposit == null ? 'Monto inválido' : null;
  const depositMissing = withDeposit && (deposit == null || deposit <= 0);
  const quick = total != null ? quickPayments(total, []) : null;
  const site = website.trim() ? (website.trim().startsWith('https://') ? website.trim() : `https://${website.trim().replace(/^http:\/\//, '')}`) : null;
  const money = (n: number) => formatMoney(n, currency, { cents: true });
  const categoryName = categories.find((c) => c.category_id === categoryId)?.name;

  const changeItems = (next: EditableItem[]) => {
    setItems(next);
    setItemsTouched(true);
  };

  const attach = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (res.canceled) return;
    setFiles((list) => [...list, ...res.assets.map((a) => ({ name: a.name, uri: a.uri, mimeType: a.mimeType ?? null, file: a.file }))]);
  };

  const submit = async () => {
    try {
      const { vendor } = await save.mutateAsync({
        vendor: {
          id,
          updated_at: version,
          kind,
          name: name.trim(),
          category_id: categoryId || null,
          // Un gasto propio ya está resuelto: no se cotiza.
          stage: own ? 'hired' : stage,
          price_basis: perPerson ? 'per_person' : 'total',
          // Por persona, el precio cotizado lo calcula la base con los invitados.
          quoted_amount: perPerson ? null : amount ? quoted : null,
          unit_price: perPerson ? unitValue : null,
          guest_basis: guestBasis,
          vat_mode: vatMode,
          vat_rate: Number(vatRate),
          currency,
          contact_name: own ? null : contact.trim() || null,
          phone: own ? null : phone.trim() || null,
          email: own ? null : email.trim() || null,
          instagram: own ? null : instagram.trim() || null,
          website: own ? null : site,
          notes: notes.trim() || null,
          rating: own ? null : rating,
          quote_valid_until: own ? null : dateOrNull(validUntil),
          deposit_required: own ? null : depositRequired.trim() || null,
        },
        deposit: withDeposit
          ? { id: existingDeposit?.id, amount: deposit!, paid_at: dateOrNull(depositDate) ?? todayISO() }
          : !own && existingDeposit?.paid_at && stage === 'hired' && depositPaid === 'no'
            ? // "Todavía no": la seña que estaba como pagada queda pendiente (no se borra).
              { id: existingDeposit.id, amount: Number(existingDeposit.amount), paid_at: null }
            : null,
        items: itemsTouched ? items.filter((i) => i.label.trim()).map((i) => ({ label: i.label.trim(), included: i.included })) : undefined,
        files,
      });
      // Nuevo: directo a su detalle (la caché ya lo tiene). Editado: de vuelta adonde estaba.
      if (id) router.back();
      else router.replace({ pathname: '/proveedores/[id]', params: { id: vendor.id } });
    } catch (e) {
      if (e instanceof ConflictError) onConflict();
    }
  };

  const title = own ? (id ? 'Editar gasto propio' : 'Lo resolvemos nosotros') : id ? 'Editar proveedor' : 'Nuevo proveedor';

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <ConflictNotice show={conflict} />
      {own ? (
        <Text tone="muted">Algo que resuelven ustedes, sin proveedor. Cargá el monto y después los pagos.</Text>
      ) : null}
      <Field
        label={own ? 'Qué es' : 'Nombre'}
        value={name}
        onChangeText={setName}
        placeholder={own ? 'Bebida comprada en la frontera' : undefined}
      />
      <CategoryPicker weddingId={w.id} value={categoryId} onChange={setCategoryId} />
      {own ? null : <Choice label="¿Lo contrataron?" value={stage} onChange={setStage} options={VENDOR_STAGES} />}
      {own ? null : (
        <Choice
          label="¿Cómo cobra?"
          value={basis}
          onChange={setBasis}
          options={[
            { value: 'total', label: 'Precio total' },
            { value: 'per_person', label: 'Por persona' },
          ]}
        />
      )}
      {perPerson ? (
        <>
          <Field
            label="Precio por persona"
            value={unit}
            onChangeText={setUnit}
            keyboardType="decimal-pad"
            placeholder="Tal como lo pasó el proveedor"
            error={unitError}
          />
          <Choice
            label="Calcular con"
            value={guestBasis}
            onChange={setGuestBasis}
            options={[
              { value: 'expected', label: `Previstos (${w.expected_guests ?? '—'})` },
              { value: 'confirmed', label: `Confirmados (${guests.yes})` },
            ]}
          />
          {people == null ? (
            <Text variant="small" tone="warn">
              Cargá los invitados previstos en Ajustes › Datos de la boda para calcular el total.
            </Text>
          ) : (
            <Text variant="small" tone="muted">
              El total se actualiza solo cuando cambian los {guestBasis === 'confirmed' ? 'confirmados' : 'invitados previstos'}.
            </Text>
          )}
        </>
      ) : (
        <Field
          label={own ? 'Costo' : 'Precio cotizado'}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="Tal como lo pasó el proveedor"
          error={amountError}
        />
      )}
      <Choice label="¿Incluye IVA?" value={vatMode} onChange={setVatMode} options={VAT_MODES} />
      {vatMode === 'plus' ? (
        <>
          <Choice
            label="Tasa"
            value={vatRate}
            onChange={setVatRate}
            options={[
              { value: '22', label: '22%' },
              { value: '10', label: '10%' },
            ]}
          />
          <Text variant="small" tone="muted">
            10% solo para comida u hotelería.
          </Text>
        </>
      ) : null}
      {quoted != null ? (
        <View style={{ gap: 2 }}>
          {perPerson ? (
            <Text tone="muted">
              {money(unitValue!)} × {people} personas = {money(quoted)}
            </Text>
          ) : null}
          <Text style={{ fontWeight: '600' }}>
            {vatMode === 'plus'
              ? vatLine(quoted, Number(vatRate), currency)
              : `Total: ${money(quoted)}${vatMode === 'included' ? ' (con IVA)' : ' (no cobra IVA)'}`}
          </Text>
        </View>
      ) : null}
      <Choice
        label="Moneda"
        value={currency}
        onChange={setCurrency}
        disabled={hasPayments}
        options={[
          { value: 'USD', label: 'Dólares' },
          { value: 'UYU', label: 'Pesos' },
        ]}
      />
      {hasPayments ? (
        <Text variant="small" tone="muted">
          Ya tiene pagos cargados en esta moneda: no se puede cambiar.
        </Text>
      ) : null}
      {priceMissing ? (
        <Text variant="small" tone="warn">
          {own ? 'Cargá el costo para saber cuánto resta pagar.' : 'Si lo contrataron, cargá el precio: así se sabe cuánto resta pagar.'}
        </Text>
      ) : null}
      {!own && stage === 'hired' ? (
        <>
          <SectionTitle title="Seña" />
          <Choice
            label="¿Ya pagaron una seña?"
            value={depositPaid}
            onChange={setDepositPaid}
            options={[
              { value: 'yes', label: 'Sí' },
              { value: 'no', label: 'Todavía no' },
            ]}
          />
          {depositPaid === 'yes' ? (
            <>
              <Field
                label={`Monto de la seña (${currency === 'UYU' ? 'pesos' : 'dólares'})`}
                value={depositAmount}
                onChangeText={setDepositAmount}
                keyboardType="decimal-pad"
                error={depositError}
              />
              {quick && total ? (
                <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                  <Button
                    title="30%"
                    variant="secondary"
                    style={{ minHeight: 38 }}
                    onPress={() => setDepositAmount(amountToInput(quick.pct30))}
                  />
                  <Button
                    title="50%"
                    variant="secondary"
                    style={{ minHeight: 38 }}
                    onPress={() => setDepositAmount(amountToInput(quick.pct50))}
                  />
                  <Text variant="small" tone="muted">
                    del total con IVA ({money(total)})
                  </Text>
                </Row>
              ) : null}
              <DateField label="Fecha de la seña" value={depositDate} onChange={setDepositDate} />
            </>
          ) : existingDeposit?.paid_at ? (
            <Text variant="small" tone="muted">
              La seña que estaba como pagada queda pendiente.
            </Text>
          ) : null}
        </>
      ) : null}
      {own ? null : (
        <>
          <SectionTitle title="Qué incluye" />
          <QuoteItemsEditor items={items} onChange={changeItems} categoryName={categoryName} />

          <SectionTitle title="El presupuesto" />
          <StarsInput label="Nos gustó" value={rating} onChange={setRating} />
          <DateField label="Válido hasta" value={validUntil} onChange={setValidUntil} />
          <Field label="Seña requerida" value={depositRequired} onChangeText={setDepositRequired} placeholder="30% al reservar" maxLength={80} />
          <Attachments w={w} vendorId={id} pending={files} onRemovePending={(f) => setFiles((l) => l.filter((x) => x !== f))} />
          <Button title="Adjuntar el presupuesto (PDF o foto)" variant="secondary" onPress={attach} />

          <SectionTitle title="Contacto" />
          <Field label="Persona de contacto" value={contact} onChangeText={setContact} />
          <Field label="Teléfono" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Field label="Mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          <Field label="Instagram" value={instagram} onChangeText={setInstagram} autoCapitalize="none" />
          <Field label="Web" value={website} onChangeText={setWebsite} autoCapitalize="none" keyboardType="url" />
        </>
      )}
      <Field label="Notas" value={notes} onChangeText={setNotes} multiline />
      <ErrorText error={save.error} />
      <Button
        title="Guardar"
        onPress={submit}
        loading={save.isPending}
        disabled={!name.trim() || !!amountError || !!unitError || priceMissing || !!depositError || depositMissing}
      />
    </Screen>
  );
}

/** Los adjuntos ya subidos (se abren o se quitan) y los que se suben al guardar. */
function Attachments({
  w,
  vendorId,
  pending,
  onRemovePending,
}: {
  w: Wedding;
  vendorId?: string;
  pending: PickedFile[];
  onRemovePending: (f: PickedFile) => void;
}) {
  const saved = (useVendorFiles(w.id).data ?? []).filter((f) => f.vendor_id === vendorId);
  const remove = useDeleteVendorFile(w.id);
  const onRemove = async (f: VendorFile) => {
    if (await confirm('Quitar adjunto', `Se borra “${f.name}”.`, 'Quitar')) remove.mutate(f);
  };
  if (!saved.length && !pending.length) return null;
  return (
    <View style={{ gap: 4 }}>
      {saved.map((f) => (
        <Row key={f.id}>
          <Button
            title={f.name}
            variant="link"
            style={{ flex: 1, alignItems: 'flex-start' }}
            onPress={async () => Linking.openURL(await vendorFileUrl(f))}
          />
          <IconButton icon="trash-outline" label={`Quitar ${f.name}`} onPress={() => onRemove(f)} />
        </Row>
      ))}
      {pending.map((f) => (
        <Row key={f.uri}>
          <Text style={{ flex: 1 }} numberOfLines={1}>
            {f.name}
          </Text>
          <Text variant="small" tone="muted">
            Se sube al guardar
          </Text>
          <IconButton icon="close" label={`Quitar ${f.name}`} onPress={() => onRemovePending(f)} />
        </Row>
      ))}
      <ErrorText error={remove.error} />
    </View>
  );
}
