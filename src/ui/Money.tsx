import { useRef } from 'react';
import { Platform, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';

import { useFx } from '@/features/exchange';
import type { Currency, Payment, Vendor, Wedding } from '@/lib/database.types';
import { todayISO } from '@/lib/dates';
import { equivalentText, fxShort, staleNotice } from '@/lib/fx';
import { formatMoney } from '@/lib/money';
import { convertedTotals, currenciesOf, needsConversion, totalsByCurrency } from '@/lib/totals';
import { useWeddingState } from '@/providers/WeddingProvider';

import { Choice, Meter, Row, Text } from './components';
import { space, useColors } from './theme';
import { useTooltip, type AnchorRef } from './Tooltip';
import { useMoneyView, type MoneyView } from './useMoneyView';

const web = Platform.OS === 'web';

type TextProps = { variant?: 'body' | 'small' | 'big' | 'heading'; tone?: 'muted' | 'accent' | 'good' | 'warn' | 'primary'; style?: TextStyle };

/**
 * Un monto, siempre en su moneda. El equivalente en la otra moneda aparece a pedido, en una burbuja:
 * en web al pasar el mouse; en el teléfono al tocarlo (trigger 'press', en el detalle) o al mantenerlo
 * apretado (trigger 'longpress', en las listas, donde tocar la tarjeta abre el detalle: ese toque se
 * pasa con onPress). Con lector de pantalla, el equivalente se lee junto con el monto.
 */
export function Money({
  amount,
  currency,
  cents,
  trigger = 'press',
  onPress,
  label,
  containerStyle,
  ...text
}: TextProps & {
  amount: number | null | undefined;
  currency: Currency;
  cents?: boolean;
  trigger?: 'press' | 'longpress';
  onPress?: () => void;
  /** Se lee antes del monto: "Resta pagar US$ 1.500". */
  label?: string;
  containerStyle?: ViewStyle;
}) {
  const { wedding } = useWeddingState();
  const fx = useFx(wedding);
  const tooltip = useTooltip();
  const ref = useRef<AnchorRef>(null);
  const shown = formatMoney(amount, currency, { cents });
  const tip = amount != null && tooltip ? equivalentText(Number(amount), currency, fx, todayISO()) : null;
  const a11y = [label, shown].filter(Boolean).join(' ') + (tip ? `, ${tip.replace('≈', 'aproximadamente')}` : '');
  const plain = !tip && !onPress;
  const body = (
    <Text variant={text.variant} tone={text.tone} style={text.style} accessibilityLabel={plain && label ? a11y : undefined}>
      {shown}
    </Text>
  );

  if (plain) return containerStyle ? <View style={containerStyle}>{body}</View> : body;
  const stale = staleNotice(fx);
  const open = (sticky: boolean) => tip && tooltip?.show(ref.current, stale ? `${tip}\n${stale}` : tip, sticky);
  return (
    <Pressable
      ref={ref}
      style={containerStyle}
      accessibilityLabel={a11y}
      onHoverIn={web ? () => open(false) : undefined}
      onHoverOut={web ? () => tooltip?.hide() : undefined}
      onFocus={web ? () => open(false) : undefined}
      onBlur={web ? () => tooltip?.hide() : undefined}
      onPress={trigger === 'press' && tip ? () => open(true) : onPress}
      onLongPress={trigger === 'longpress' && tip ? () => open(true) : undefined}>
      {body}
    </Pressable>
  );
}

type Line = { amount: number; currency: Currency };
const isLong = (lines: Line[]) => lines.length > 1 || lines.some((l) => formatMoney(l.amount, l.currency).length > 9);

/** Un total del resumen: una línea por moneda (o una sola, ya convertida). */
export function MoneyStat({
  label,
  lines,
  hint,
  tone,
  compact,
}: {
  label: string;
  lines: Line[];
  hint?: string;
  tone?: 'accent' | 'good';
  /** Letra más chica (para que entren varias líneas o montos largos). */
  compact?: boolean;
}) {
  const long = compact ?? isLong(lines);
  return (
    <View role="group" aria-label={label} style={{ flexGrow: 1, flexBasis: 150, gap: 2, paddingVertical: space.sm }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      {lines.map((l) => (
        <Money
          key={l.currency}
          amount={l.amount}
          currency={l.currency}
          variant="big"
          tone={tone}
          style={long ? { fontSize: 24 } : undefined}
          containerStyle={{ alignSelf: 'flex-start' }}
        />
      ))}
      {hint ? (
        <Text variant="small" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Montos en fila, uno por moneda ("US$ 3.000 · $ 45.000"), en chico. En listas: mantener apretado. */
export function MoneyLines({ lines, tone, onPress }: { lines: Line[]; tone?: 'muted' | 'accent'; onPress?: () => void }) {
  return (
    <Row style={{ flexWrap: 'wrap', gap: 6 }}>
      {lines.map((l, i) => (
        <Row key={l.currency} style={{ gap: 6 }}>
          {i > 0 ? (
            <Text variant="small" tone={tone}>
              ·
            </Text>
          ) : null}
          <Money amount={l.amount} currency={l.currency} variant="small" tone={tone} trigger="longpress" onPress={onPress} />
        </Row>
      ))}
    </Row>
  );
}

/** Las líneas de un total: separadas por moneda, o convertidas a una (null si falta el tipo de cambio). */
export function totalLines(
  vendors: SummaryVendor[],
  payments: SummaryPayment[],
  key: 'committed' | 'paid' | 'pending',
  view: MoneyView,
  rate: number | null,
  first: Currency,
): Line[] | null {
  if (view !== 'separate') {
    const t = convertedTotals(vendors, payments, view, rate);
    return t ? [{ amount: t[key], currency: view }] : null;
  }
  const totals = totalsByCurrency(vendors, payments);
  return currenciesOf(totals, first).map((cur) => ({ amount: totals[key][cur] ?? 0, currency: cur }));
}

type SummaryVendor = Pick<Vendor, 'id' | 'stage' | 'currency' | 'total_amount'>;
type SummaryPayment = Pick<Payment, 'vendor_id' | 'amount' | 'paid_at' | 'fx_rate'>;

/**
 * Comprometido, pagado y por pagar, con el selector "Separado · En dólares · En pesos" (solo si hay más
 * de una moneda) y la barra del presupuesto. Lo usan el Inicio y Presupuesto.
 */
export function MoneySummary({ w, vendors, payments }: { w: Wedding; vendors: SummaryVendor[]; payments: SummaryPayment[] }) {
  const c = useColors();
  const fx = useFx(w);
  const [saved, setView] = useMoneyView();
  const totals = totalsByCurrency(vendors, payments);
  const currencies = currenciesOf(totals, w.currency);
  const multi = currencies.length > 1;
  const view = multi ? saved : 'separate';
  const converted = view === 'separate' ? null : convertedTotals(vendors, payments, view, fx.rate);

  const lines = (key: 'committed' | 'paid' | 'pending'): Line[] => {
    if (view !== 'separate') return converted ? [{ amount: converted[key], currency: view }] : [];
    if (!currencies.length) return [{ amount: 0, currency: w.currency }];
    return currencies.map((cur) => ({ amount: totals[key][cur] ?? 0, currency: cur }));
  };

  // El presupuesto tiene una sola moneda: la barra compara todo convertido a esa.
  const budget = Number(w.budget_total ?? 0);
  const barConverts = needsConversion(totals, w.currency);
  const inBudget = budget > 0 ? convertedTotals(vendors, payments, w.currency, fx.rate) : null;
  const over = !!inBudget && inBudget.committed > budget;
  const converting = view !== 'separate' || (budget > 0 && barConverts);
  const stale = converting ? staleNotice(fx) : null;
  // Los tres totales con la misma letra.
  const compact = (['committed', 'paid', 'pending'] as const).some((k) => isLong(lines(k)));

  return (
    <View style={{ gap: space.sm }}>
      {multi ? (
        <Choice
          label="Ver los totales"
          value={view}
          onChange={setView}
          options={[
            { value: 'separate', label: 'Separado' },
            { value: 'USD', label: 'En dólares' },
            { value: 'UYU', label: 'En pesos' },
          ]}
        />
      ) : null}
      {view !== 'separate' && !converted ? (
        <Text tone="warn" variant="small">
          Falta el tipo de cambio para convertir. Cargalo en Ajustes › Datos de la boda.
        </Text>
      ) : (
        <Row style={{ flexWrap: 'wrap', gap: space.md, alignItems: 'flex-start' }}>
          <MoneyStat label="Comprometido" lines={lines('committed')} hint="Incluye IVA" compact={compact} />
          <MoneyStat label="Pagado" lines={lines('paid')} compact={compact} />
          <MoneyStat label="Por pagar" lines={lines('pending')} compact={compact} />
        </Row>
      )}
      {converted ? (
        <Text variant="small" tone="muted">
          Pagado al cambio de cada pago, pendiente al de hoy ({fxShort(fx)})
        </Text>
      ) : null}

      {budget > 0 ? (
        inBudget ? (
          <>
            <Meter
              parts={[
                { value: (inBudget.paid / budget) * 100, color: c.good },
                { value: (inBudget.pending / budget) * 100, color: c.muted },
              ]}
            />
            <Text variant="small" tone={over ? 'accent' : 'muted'}>
              {formatMoney(inBudget.committed, w.currency)} de {formatMoney(budget, w.currency)} del presupuesto
              {barConverts ? ` · aprox., al cambio de hoy (${fxShort(fx)})` : ''}
              {over ? `. Se pasan por ${formatMoney(inBudget.committed - budget, w.currency)}.` : ''}
            </Text>
          </>
        ) : (
          <Text tone="warn" variant="small">
            Hay montos en otra moneda y falta el tipo de cambio para compararlos con el presupuesto. Cargalo en Ajustes ›
            Datos de la boda.
          </Text>
        )
      ) : null}
      {stale ? (
        <Text tone="warn" variant="small">
          {stale}
        </Text>
      ) : null}
    </View>
  );
}
