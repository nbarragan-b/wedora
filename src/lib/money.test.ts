/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { amountToInput, parseAmount, quickPayments, vatLine, withVat } from './money.ts';

describe('parseAmount (formato uruguayo)', () => {
  const cases: [string, number | null][] = [
    // Punto de miles, coma decimal
    ['1.500', 1500],
    ['1.500,50', 1500.5],
    ['1500', 1500],
    ['$ 12.000', 12000],
    ['US$ 3.000', 3000],
    ['U$S 300', 300],
    ['1.234.567', 1234567],
    ['1.000.000,00', 1000000],
    ['1,5', 1.5],
    ['1500,50', 1500.5],
    ['12 000', 12000],
    ['  40,25 ', 40.25],
    // Sin coma: si después del último punto no hay exactamente 3 cifras, es decimal
    ['12.5', 12.5],
    ['12.50', 12.5],
    ['40.1234', 40.1234],
    ['1.234.5', 1234.5],
    ['0.500', 0.5],
    ['.5', 0.5],
    ['0', 0],
    // Inválidos
    ['', null],
    ['abc', null],
    ['-100', null],
    ['1,2,3', null],
    ['1,500.50', null],
    ['12345.678', null],
    ['1.50.000', null],
    ['1e3', null],
    ['$', null],
  ];
  for (const [input, expected] of cases) {
    test(`"${input}" → ${expected}`, () => assert.equal(parseAmount(input), expected));
  }
});

describe('amountToInput', () => {
  test('lo que se muestra en el formulario se vuelve a leer igual', () => {
    for (const n of [0, 300, 1500, 1500.5, 40.125, 12.34, 1234567.89]) assert.equal(parseAmount(amountToInput(n)), n);
  });
  test('vacío si no hay monto', () => assert.equal(amountToInput(null), ''));
});

// Intl pone un espacio duro entre el símbolo y el número: en pantalla se ve igual.
const plain = (s: string) => s.replace(/\u00a0/g, ' ');

describe('IVA', () => {
  test('+ 22%', () => assert.deepEqual(withVat(3000, 'plus', 22), { quoted: 3000, vat: 660, total: 3660 }));
  test('+ 10%', () => assert.deepEqual(withVat(1000, 'plus', 10), { quoted: 1000, vat: 100, total: 1100 }));
  test('ya incluido', () => assert.deepEqual(withVat(3000, 'included', 22), { quoted: 3000, vat: 0, total: 3000 }));
  test('no corresponde', () => assert.deepEqual(withVat(3000, 'none', 22), { quoted: 3000, vat: 0, total: 3000 }));
  test('redondeo igual que la base: 1.234,56 + 22% = 1.506,16', () =>
    assert.deepEqual(withVat(1234.56, 'plus', 22), { quoted: 1234.56, vat: 271.6, total: 1506.16 }));
  test('las mitades redondean hacia arriba, como round() de Postgres', () => assert.equal(withVat(0.25, 'plus', 10).total, 0.28));
  test('cálculo en vivo', () => assert.equal(plain(vatLine(3000, 22, 'USD')), 'US$ 3.000 + IVA 22% (US$ 660) = US$ 3.660'));
  test('cálculo en vivo con centavos', () =>
    assert.equal(plain(vatLine(1234.56, 22, 'UYU')), '$ 1.234,56 + IVA 22% ($ 271,60) = $ 1.506,16'));
});

describe('botones rápidos de pago', () => {
  test('30% y 50% del total con IVA, redondeados a 2 decimales', () => {
    const q = quickPayments(1506.16, []);
    assert.equal(q.pct30, 451.85);
    assert.equal(q.pct50, 753.08);
    assert.equal(q.remaining, 1506.16);
  });
  test('saldo restante = total − pagado − pendientes ya cargados', () => {
    const q = quickPayments(3660, [
      { amount: 1000, paid_at: '2026-12-01' },
      { amount: 500.5, paid_at: null },
    ]);
    assert.equal(q.paid, 1000);
    assert.equal(q.pending, 500.5);
    assert.equal(q.remaining, 2159.5);
  });
  test('si ya está todo cargado, el saldo restante es 0', () =>
    assert.equal(quickPayments(1000, [{ amount: 600, paid_at: null }, { amount: 600, paid_at: '2026-12-01' }]).remaining, 0));
});
