/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { todayISO, toISO } from './dates.ts';
import type { ExchangeRate } from './database.types';
import { convert, equivalentText, fxPhrase, weddingFx, type Fx } from './fx.ts';
import { convertedTotals, currenciesOf, needsConversion, totalsByCurrency } from './totals.ts';

const plain = (s: string | null) => s?.replace(/ /g, ' ') ?? null;

const vendors = [
  { id: 'foto', stage: 'hired' as const, currency: 'USD' as const, total_amount: 3000 },
  { id: 'flores', stage: 'hired' as const, currency: 'UYU' as const, total_amount: 84000 },
  // Lo que no está contratado no suma.
  { id: 'salon', stage: 'quoting' as const, currency: 'USD' as const, total_amount: 9000 },
  { id: 'dj', stage: 'discarded' as const, currency: 'UYU' as const, total_amount: 20000 },
];
const payments = [
  { vendor_id: 'foto', amount: 1000, paid_at: '2026-11-01', fx_rate: 41 },
  { vendor_id: 'foto', amount: 500, paid_at: null, fx_rate: null },
  { vendor_id: 'flores', amount: 21000, paid_at: '2026-12-05', fx_rate: 40 },
  { vendor_id: 'salon', amount: 100, paid_at: null, fx_rate: null },
];

describe('Totales separados por moneda', () => {
  test('dos monedas: una línea por moneda y ningún monto convertido', () => {
    const t = totalsByCurrency(vendors, payments);
    assert.deepEqual(t, {
      committed: { USD: 3000, UYU: 84000 },
      paid: { USD: 1000, UYU: 21000 },
      pending: { USD: 2000, UYU: 63000 },
    });
    assert.deepEqual(currenciesOf(t, 'UYU'), ['UYU', 'USD']);
    assert.equal(needsConversion(t, 'USD'), true);
  });

  test('todo en una sola moneda: una sola línea (y el selector de vista no aparece)', () => {
    const t = totalsByCurrency(vendors.slice(0, 1), payments);
    assert.deepEqual(currenciesOf(t, 'USD'), ['USD']);
    assert.equal(needsConversion(t, 'USD'), false);
  });

  test('sin precio cargado, cuenta lo pagado y no resta nada', () => {
    const t = totalsByCurrency([{ id: 'x', stage: 'hired', currency: 'USD', total_amount: null }], [
      { vendor_id: 'x', amount: 300, paid_at: '2026-12-01', fx_rate: 40 },
    ]);
    assert.deepEqual(t, { committed: { USD: 300 }, paid: { USD: 300 }, pending: { USD: 0 } });
  });

  test('nada contratado: ninguna moneda', () => {
    assert.deepEqual(currenciesOf(totalsByCurrency(vendors.slice(2), payments), 'USD'), []);
  });
});

describe('Vista "En dólares" / "En pesos"', () => {
  test('en dólares: lo pagado con el fx_rate de cada pago y lo pendiente con el de hoy', () => {
    // Flores: pagaron $ 21.000 a 40 (= US$ 525); restan $ 63.000 a 42 de hoy (= US$ 1.500).
    assert.deepEqual(convertedTotals(vendors, payments, 'USD', 42), { committed: 5025, paid: 1525, pending: 3500 });
  });

  test('en pesos: el dólar pagado a 41 y el pendiente a 42', () => {
    // Foto: US$ 1.000 pagados a 41 (= $ 41.000); restan US$ 2.000 a 42 (= $ 84.000).
    assert.deepEqual(convertedTotals(vendors, payments, 'UYU', 42), { committed: 209000, paid: 62000, pending: 147000 });
  });

  test('un pago sin fx_rate se convierte con el de hoy', () => {
    const t = convertedTotals(vendors.slice(1, 2), [{ vendor_id: 'flores', amount: 42000, paid_at: '2026-12-05', fx_rate: null }], 'USD', 42);
    assert.deepEqual(t, { committed: 2000, paid: 1000, pending: 1000 });
  });

  test('sin tipo de cambio no se puede convertir', () => {
    assert.equal(convertedTotals(vendors, payments, 'USD', null), null);
    // Si no hace falta convertir nada, no importa.
    assert.deepEqual(convertedTotals(vendors.slice(0, 1), payments, 'USD', null), { committed: 3000, paid: 1000, pending: 2000 });
  });

  test('conversión al centavo', () => {
    assert.equal(convert(1000, 'UYU', 'USD', 41.95), 23.84);
    assert.equal(convert(1500, 'USD', 'UYU', 40.75), 61125);
    assert.equal(convert(10, 'USD', 'USD', null), 10);
  });
});

describe('Equivalente a pedido (tooltip)', () => {
  const today = todayISO();
  const brou: Fx = { rate: 40.75, source: 'BROU', date: today, stale: false };

  test('"≈ $ 61.125 al dólar BROU de hoy (40,75)"', () => {
    assert.equal(plain(equivalentText(1500, 'USD', brou, today)), '≈ $ 61.125 al dólar BROU de hoy (40,75)');
    assert.equal(plain(equivalentText(61125, 'UYU', brou, today)), '≈ US$ 1.500 al dólar BROU de hoy (40,75)');
  });

  test('sin tipo de cambio no hay equivalente', () => {
    assert.equal(equivalentText(1500, 'USD', { rate: null, source: null, date: null, stale: false }, today), null);
  });

  test('cotización de otro día y tipo de cambio manual', () => {
    assert.equal(fxPhrase({ ...brou, date: '2026-12-04' }, '2026-12-08'), 'al dólar BROU del 4 dic (40,75)');
    assert.equal(fxPhrase({ rate: 40.5, source: 'manual', date: null, stale: false }, today), 'al tipo de cambio manual (40,50)');
  });

  test('weddingFx: automático (venta o compra), manual y respaldo', () => {
    const rate: ExchangeRate = { date: today, source: 'BROU', buy: 40.75, sell: 41.95, ebrou_buy: null, ebrou_sell: null, fetched_at: '' };
    const w = { fx_mode: 'auto' as const, fx_side: 'sell' as const, fx_ebrou: false, usd_rate: 39 };
    assert.equal(weddingFx(w, rate).rate, 41.95);
    assert.equal(weddingFx({ ...w, fx_side: 'buy' }, rate).rate, 40.75);
    assert.deepEqual(weddingFx({ ...w, fx_mode: 'manual' }, rate), { rate: 39, source: 'manual', date: null, stale: false });
    assert.equal(weddingFx(w, null).source, 'manual');
    const old = new Date();
    old.setDate(old.getDate() - 5);
    assert.equal(weddingFx(w, { ...rate, date: toISO(old) }).stale, true);
  });
});
