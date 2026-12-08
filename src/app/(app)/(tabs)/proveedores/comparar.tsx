import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';

import { useCategories } from '@/features/categories';
import { useFx } from '@/features/exchange';
import {
  useSetVendorStage,
  useVendorFiles,
  useVendorItems,
  useVendors,
  vendorFileUrl,
  type VendorWithBalance,
} from '@/features/vendors';
import type { Wedding } from '@/lib/database.types';
import { formatShortDate } from '@/lib/dates';
import { fxShort } from '@/lib/fx';
import { formatMoney } from '@/lib/money';
import { compareRows, highlights, quoteExpired } from '@/lib/quotes';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Empty, ErrorText, Screen, SkeletonList, Text } from '@/ui/components';
import { Money } from '@/ui/Money';
import { Stars } from '@/ui/Stars';
import { space, useColors } from '@/ui/theme';

const LABEL_WIDTH = 116;
const COLUMN_WIDTH = 168;

type Row = { key: string; label: string; height: number; cell: (v: VendorWithBalance, i: number) => ReactNode };

/**
 * Los presupuestos de un rubro lado a lado: una columna por proveedor que sigue cotizando (en el teléfono,
 * con scroll horizontal y la primera columna fija). "Elegir este" lo contrata y pregunta qué hacer con los demás.
 */
export default function Comparar() {
  const { categoryId } = useLocalSearchParams<{ categoryId: string }>();
  const w = useWedding();
  const vendorsQ = useVendors(w.id);
  const category = useCategories(w.id).data?.find((c) => c.category_id === categoryId);
  const [chosen, setChosen] = useState<{ vendor: VendorWithBalance; others: VendorWithBalance[] } | null>(null);
  // Los que se comparan quedan fijos al abrir: al elegir uno deja de cotizar, pero la tabla no cambia de golpe.
  const [ids, setIds] = useState<string[] | null>(null);
  if (!ids && vendorsQ.data) {
    setIds(vendorsQ.data.filter((v) => v.category_id === categoryId && v.stage === 'quoting').map((v) => v.id));
  }
  const title = category ? `Comparar ${category.name.toLowerCase()}` : 'Comparar';

  if (!ids) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        {vendorsQ.error ? <ErrorText error={vendorsQ.error} /> : <SkeletonList count={3} height={120} />}
      </Screen>
    );
  }
  const quoting = (vendorsQ.data ?? []).filter((v) => ids.includes(v.id));

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      {chosen ? (
        <Chosen w={w} categoryName={category?.name ?? ''} vendor={chosen.vendor} others={chosen.others} />
      ) : quoting.length >= 2 ? (
        <CompareTable w={w} vendors={quoting} onChosen={(vendor) => setChosen({ vendor, others: quoting.filter((v) => v.id !== vendor.id) })} />
      ) : (
        <Empty text="Para comparar hacen falta al menos dos presupuestos en “Cotizando” en este rubro." />
      )}
    </Screen>
  );
}

function CompareTable({ w, vendors, onChosen }: { w: Wedding; vendors: VendorWithBalance[]; onChosen: (v: VendorWithBalance) => void }) {
  const c = useColors();
  const fx = useFx(w);
  const ids = vendors.map((v) => v.id);
  const items = (useVendorItems(w.id).data ?? []).filter((i) => ids.includes(i.vendor_id));
  const files = useVendorFiles(w.id).data ?? [];
  const hire = useSetVendorStage(w);
  const best = highlights(vendors, w.currency, fx.rate);
  const perPerson = vendors.some((v) => v.price_basis === 'per_person');

  const choose = async (v: VendorWithBalance) => {
    await hire.mutateAsync({ ids: [v.id], stage: 'hired' });
    onChosen(v);
  };

  const rows: Row[] = [
    {
      key: 'name',
      label: '',
      height: 88,
      cell: (v) => (
        <View style={{ gap: 4 }}>
          <Text style={{ fontWeight: '700' }} numberOfLines={2}>
            {v.name}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {best.cheapest.includes(v.id) ? <Badge text="Más barato" tone="good" /> : null}
            {best.best.includes(v.id) ? <Badge text="Mejor valorado" tone="warn" /> : null}
          </View>
        </View>
      ),
    },
    {
      key: 'total',
      label: 'Precio con IVA',
      height: 64,
      cell: (v) =>
        v.total_amount == null ? (
          <Text tone="muted">Sin precio</Text>
        ) : (
          <View>
            <Money amount={v.total_amount} currency={v.currency} style={{ fontWeight: '700' }} containerStyle={{ alignSelf: 'flex-start' }} />
            {v.price_basis === 'per_person' ? (
              <Text variant="small" tone="muted">
                a {v.priced_guests ?? '—'} personas
              </Text>
            ) : null}
          </View>
        ),
    },
    ...(perPerson
      ? [
          {
            key: 'unit',
            label: 'Por persona',
            height: 48,
            cell: (v: VendorWithBalance) =>
              v.price_basis === 'per_person' && v.unit_price != null ? (
                <Text>
                  {formatMoney(v.unit_price, v.currency, { cents: true })}
                  {v.vat_mode === 'plus' ? ' + IVA' : ''}
                </Text>
              ) : (
                <Dash />
              ),
          },
        ]
      : []),
    { key: 'deposit', label: 'Seña requerida', height: 56, cell: (v) => (v.deposit_required ? <Text numberOfLines={2}>{v.deposit_required}</Text> : <Dash />) },
    {
      key: 'valid',
      label: 'Válido hasta',
      height: 48,
      cell: (v) =>
        v.quote_valid_until ? (
          <Text tone={quoteExpired(v) ? 'accent' : undefined}>
            {quoteExpired(v) ? 'Venció el ' : ''}
            {formatShortDate(v.quote_valid_until)}
          </Text>
        ) : (
          <Dash />
        ),
    },
    { key: 'rating', label: 'Nos gustó', height: 44, cell: (v) => <Stars value={v.rating} /> },
    ...compareRows(items, ids).map((r, n) => ({
      key: `item-${n}`,
      label: r.label,
      height: 44,
      cell: (_v: VendorWithBalance, i: number) => {
        const value = r.cells[i];
        const said = value == null ? 'no lo menciona' : value ? 'incluye' : 'no incluye';
        return (
          <Text
            accessibilityLabel={`${r.label}: ${said}`}
            tone={value == null ? 'muted' : value ? 'good' : 'accent'}
            style={{ fontSize: 18, fontWeight: '700' }}>
            {value == null ? '—' : value ? '✓' : '✗'}
          </Text>
        );
      },
    })),
    { key: 'notes', label: 'Notas', height: 96, cell: (v) => (v.notes ? <Text variant="small" numberOfLines={4}>{v.notes}</Text> : <Dash />) },
    {
      key: 'file',
      label: 'Presupuesto',
      height: 48,
      cell: (v) => {
        const file = files.find((f) => f.vendor_id === v.id);
        return file ? (
          <Button
            title="Ver adjunto"
            variant="link"
            style={{ alignItems: 'flex-start', paddingHorizontal: 0 }}
            onPress={async () => Linking.openURL(await vendorFileUrl(file))}
          />
        ) : (
          <Dash />
        );
      },
    },
    {
      key: 'choose',
      label: '',
      height: 64,
      cell: (v) => <Button title="Elegir este" variant="secondary" onPress={() => choose(v)} loading={hire.isPending && hire.variables?.ids[0] === v.id} />,
    },
  ];

  const cell = (height: number) => [styles.cell, { height, borderBottomColor: c.border }];
  return (
    <>
      <Text variant="small" tone="muted">
        Los que siguen cotizando, lado a lado. Al elegir uno queda contratado.
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: LABEL_WIDTH }}>
          {rows.map((r) => (
            <View key={r.key} style={cell(r.height)}>
              <Text variant="small" tone="muted" numberOfLines={3}>
                {r.label}
              </Text>
            </View>
          ))}
        </View>
        <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
          {vendors.map((v, i) => (
            <View key={v.id} role="group" aria-label={v.name} style={{ width: COLUMN_WIDTH, borderLeftWidth: 1, borderLeftColor: c.border }}>
              {rows.map((r) => (
                <View key={r.key} style={cell(r.height)}>
                  {r.cell(v, i)}
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      </View>
      {best.mixed && best.cheapest.length ? (
        <Text variant="small" tone="muted">
          “Más barato” compara al cambio de hoy ({fxShort(fx)}): hay precios en pesos y en dólares.
        </Text>
      ) : null}
      {best.missingRate ? (
        <Text variant="small" tone="warn">
          Hay precios en pesos y en dólares: cargá el tipo de cambio en Ajustes › Datos de la boda para saber cuál es más barato.
        </Text>
      ) : null}
      <ErrorText error={hire.error} />
    </>
  );
}

/** Después de elegir: pregunta si los demás del rubro pasan a "Descartado". */
function Chosen({ w, categoryName, vendor, others }: { w: Wedding; categoryName: string; vendor: VendorWithBalance; others: VendorWithBalance[] }) {
  const discard = useSetVendorStage(w);
  const done = () => router.replace({ pathname: '/proveedores/[id]', params: { id: vendor.id } });
  const one = others.length === 1;
  return (
    <Card>
      <Text variant="heading">Eligieron a {vendor.name}</Text>
      <Text tone="muted">Quedó como contratado{categoryName ? ` en ${categoryName}` : ''}.</Text>
      {others.length ? (
        <>
          <Text style={{ fontWeight: '600' }}>
            {one
              ? `¿${others[0].name} pasa a “Descartado”?`
              : `¿Los otros ${others.length} (${others.map((o) => o.name).join(', ')}) pasan a “Descartado”?`}
          </Text>
          <Button
            title="Sí"
            loading={discard.isPending}
            onPress={() => discard.mutate({ ids: others.map((o) => o.id), stage: 'discarded' }, { onSuccess: done })}
          />
          <Button title={one ? 'No, dejarlo' : 'No, dejarlos'} variant="secondary" onPress={done} />
          <ErrorText error={discard.error} />
        </>
      ) : (
        <Button title={`Ver a ${vendor.name}`} onPress={done} />
      )}
    </Card>
  );
}

function Dash() {
  return <Text tone="muted">—</Text>;
}

const styles = StyleSheet.create({
  cell: { borderBottomWidth: 1, paddingHorizontal: space.sm, justifyContent: 'center' },
});
