/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parseBcu, parseBrou } from './parse.ts';

// Respuestas reales de datosUruguay.com (diciembre 2026), recortadas.
const brou = {
  data: { currency: 'usd', bank: 'BROU', buy: 40.75, sell: 41.95, average: 41.35, as_of: '2026-12-08T17:31:11Z' },
  meta: { source: 'BROU', unit: 'UYU/USD', license: 'CC-BY-4.0' },
};
const bcu = {
  data: [
    { date: '2026-12-04', series: 'usd', value: 41.233 },
    { date: '2026-12-07', series: 'usd', value: 41.139 },
  ],
};

describe('parseBrou', () => {
  test('compra y venta, con la fecha de Montevideo', () =>
    assert.deepEqual(parseBrou(brou), {
      date: '2026-12-08',
      source: 'BROU',
      buy: 40.75,
      sell: 41.95,
      ebrou_buy: null,
      ebrou_sell: null,
    }));
  test('a las 01:00 UTC todavía es el día anterior en Montevideo', () =>
    assert.equal(parseBrou({ data: { ...brou.data, as_of: '2026-12-09T01:00:00Z' } })?.date, '2026-12-08'));
  test('eBROU si viene', () => {
    const r = parseBrou({ data: { ...brou.data, ebrou: { buy: 41.05, sell: 41.65 } } });
    assert.equal(r?.ebrou_buy, 41.05);
    assert.equal(r?.ebrou_sell, 41.65);
  });
  test('fuera de rango → nada', () => assert.equal(parseBrou({ data: { ...brou.data, sell: 4195 } }), null));
  test('respuesta rota → nada', () => {
    assert.equal(parseBrou(null), null);
    assert.equal(parseBrou({ error: { code: 'unavailable' } }), null);
  });
});

describe('parseBcu', () => {
  test('toma el último día', () =>
    assert.deepEqual(parseBcu(bcu), { date: '2026-12-07', source: 'BCU', buy: 41.139, sell: 41.139, ebrou_buy: null, ebrou_sell: null }));
  test('fuera de rango → nada', () => assert.equal(parseBcu({ data: [{ date: '2026-12-07', value: 0.41 }] }), null));
  test('vacío → nada', () => assert.equal(parseBcu({ data: [] }), null));
});
