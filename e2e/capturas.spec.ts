import type { Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import { todayISO } from '../src/lib/dates';

import { type Backend } from './support/backend';
import { button, choice, expect, field, login, test } from './support/fixtures';
import { seedExchangeRate, seedHousehold, seedItems, seedPayment, seedVendor, seedWedding } from './support/seed';

// Capturas para revisar a ojo (qa/screenshots). Solo corre con QA_SCREENSHOTS=1: `npm run qa:screenshots`.
test.skip(!process.env.QA_SCREENSHOTS, 'Las capturas se sacan con npm run qa:screenshots');

const OUT = path.join(__dirname, '..', 'qa', 'screenshots');

/** Una boda con datos de todo tipo, para que cada pantalla tenga algo que mostrar. */
async function seedEverything(backend: Backend) {
  const w = await seedWedding(backend);
  await backend.as('nico', `update weddings set budget_total = 30000, rsvp_deadline = '2027-10-01', guest_quota_a = 110, guest_quota_b = 100 where id = $1`, [w]);
  await seedExchangeRate(backend, todayISO());
  const catering = await seedVendor(backend, w, { name: 'Catering Gourmet', quoted: 12000, vat: 'plus', category: 'Catering' });
  await seedPayment(backend, w, catering, { amount: 3660, paid: '2026-11-20', kind: 'deposit', fx: 41.2 });
  await seedPayment(backend, w, catering, { amount: 5000, due: '2027-03-01' });
  await seedVendor(backend, w, { name: 'Chacra San José', stage: 'quoting', quoted: 9000, category: 'Salón' });
  const foto = await seedVendor(backend, w, { name: 'Foto Pérez', quoted: 3000, category: 'Foto y video' });
  await seedPayment(backend, w, foto, { amount: 900, paid: '2026-12-01', kind: 'deposit', fx: 41.5 });
  await seedPayment(backend, w, foto, { amount: 2100, due: '2027-11-01', kind: 'balance' });
  const [{ id: bebida }] = await backend.as<{ id: string }>('nico', `insert into vendors (wedding_id, name, kind, stage, quoted_amount, currency, notes, category_id)
    values ($1, 'Bebida comprada en la frontera', 'own', 'hired', 45000, 'UYU', 'Whisky y espumante',
            (select id from categories where wedding_id = $1 and name = 'Bebida')) returning id`, [w]);
  await seedVendor(backend, w, { name: 'DJ sin precio', category: 'Música y DJ' });
  // Tres presupuestos de flores para comparar (uno en pesos).
  const flores = [
    await seedVendor(backend, w, { name: 'Flores del Prado', stage: 'quoting', quoted: 2400, category: 'Ambientación y flores', rating: 5 }),
    await seedVendor(backend, w, { name: 'Jardín Botánico Deco', stage: 'quoting', quoted: 85000, currency: 'UYU', category: 'Ambientación y flores', rating: 3, notes: 'Pueden sumar velas' }),
    await seedVendor(backend, w, { name: 'Pétalos', stage: 'quoting', quoted: 1900, vat: 'plus', category: 'Ambientación y flores' }),
  ];
  await seedItems(backend, flores[0], [['Centros de mesa', true], ['Ramo', true], ['Arco de la ceremonia', true], ['Montaje y desmontaje', false]]);
  await seedItems(backend, flores[1], [['Centros de mesa', true], ['Ramo', false], ['Montaje y desmontaje', true]]);
  await seedItems(backend, flores[2], [['Centros de mesa', true], ['Arco de la ceremonia', false]]);
  await backend.as('nico', `update vendors set quote_valid_until = '2026-11-30', deposit_required = '50% al confirmar' where id = $1`, [flores[2]]);
  await backend.as('nico', `update vendors set deposit_required = '30% al reservar', quote_valid_until = '2027-02-28' where id = $1`, [flores[0]]);
  const perez = await seedHousehold(backend, w, { name: 'Familia Pérez', side: 'a', people: ['Jorge Pérez', 'Marta Gómez', 'Tomi Pérez'], group: 'Familia' });
  await seedHousehold(backend, w, { name: 'Los Silva', side: 'b', people: ['Pablo Silva', 'Lucía Silva'], group: 'Amigos facultad' });
  await seedHousehold(backend, w, { name: 'Carla Méndez', side: 'both', people: [], group: 'Trabajo de Sofía' });
  const guests = await backend.as<{ id: string }>('nico', `select id from guests where household_id = $1 order by position`, [perez.id]);
  const [{ version }] = await backend.as<{ version: string }>('anon', `select public.rsvp_get($1) ->> 'version' as version`, [perez.token]);
  await backend.as('anon', `select public.rsvp_submit($1, $2::jsonb, $3)`, [
    perez.token,
    JSON.stringify(guests.map((g, i) => ({ id: g.id, attending: i < 2, menu: i === 0 ? 'vegetarian' : 'standard' }))),
    version,
  ]);
  // Tareas: dos agregadas de las sugerencias (una hecha), una propia y una sugerencia descartada.
  await backend.as('nico', `insert into tasks (wedding_id, title, stage, suggestion_key, due_date, assignee, done_at) values
    ($1, 'Fijar la fecha', '12m', 'set-date', '2027-02-13', null, now()),
    ($1, 'Elegir y contratar el catering', '12m', 'hire-catering', '2027-01-15', 'planner', null),
    ($1, 'Probar peinados con la tía', '6m', null, '2027-06-10', 'b', null)`, [w]);
  await backend.as('nico', `insert into dismissed_suggestions (wedding_id, key) values ($1, 'venue-questions')`, [w]);
  const ids = await backend.as<{ catering: string; cat: string; task: string; household: string; flores: string; bebida: string }>(
    'nico',
    `select $2::text as catering, (select id from categories where wedding_id = $1 and name = 'Catering')::text as cat,
            (select id from tasks where wedding_id = $1 and title = 'Elegir y contratar el catering')::text as task, $3::text as household,
            (select id from categories where wedding_id = $1 and name = 'Ambientación y flores')::text as flores, $4::text as bebida`,
    [w, catering, perez.id, bebida],
  );
  return { ...ids[0], token: perez.token };
}

/** Agranda la ventana a lo que mide el contenido, para ver la pantalla entera. */
async function fullHeight(page: Page, width: number, minHeight: number) {
  const height = await page.evaluate(() => {
    let max = 0;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('div'))) {
      if (el.closest('[inert]')) continue;
      const style = getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight) max = Math.max(max, el.scrollHeight - el.clientHeight);
    }
    return max;
  });
  await page.setViewportSize({ width, height: Math.min(Math.max(minHeight, minHeight + height), 4000) });
  await page.waitForTimeout(300);
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [device, width, height] of [
    ['telefono', 390, 844],
    ['escritorio', 1280, 800],
  ] as const) {
    test(`capturas ${device} ${scheme}`, async ({ page, backend }) => {
      test.setTimeout(240_000);
      const dir = path.join(OUT, `${device}-${scheme}`);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height });

      const ids = await seedEverything(backend);
      let n = 0;
      const shot = async (name: string, url: string, before?: () => Promise<void>, fit = true) => {
        await page.setViewportSize({ width, height });
        await page.goto(url);
        await page.waitForLoadState('networkidle');
        if (fit) {
          if (before) await before();
          await page.waitForTimeout(400);
          await fullHeight(page, width, height);
        } else {
          await page.waitForTimeout(400);
          if (before) await before();
          await page.waitForTimeout(200);
        }
        await page.screenshot({ path: path.join(dir, `${String(++n).padStart(2, '0')}-${name}.png`) });
      };

      await shot('login', '/login');
      await login(page);
      await shot('inicio', '/');
      await shot('inicio-en-dolares', '/', () => choice(page, 'Ver los totales', 'En dólares').click());
      // De vuelta a "Separado" (queda guardado) para las demás pantallas.
      await choice(page, 'Ver los totales', 'Separado').click();
      await shot('proveedores', '/proveedores');
      await shot('rubros', '/proveedores?vista=rubros');
      await shot('presupuesto', '/proveedores?vista=presupuesto');
      await shot('proveedor', `/proveedores/${ids.catering}`);
      await shot('equivalente', `/proveedores/${ids.catering}`, () => field(page, /^Resta pagar/).hover(), false);
      await shot('proveedor-editar', `/proveedores/form?id=${ids.catering}`);
      await shot('proveedor-nuevo', '/proveedores/form');
      await shot('pago-registrar', `/proveedores/pago?vendorId=${ids.bebida}&mode=paid`, () => button(page, 'Avanzado').click());
      await shot('rubro', `/proveedores/rubro?id=${ids.cat}`);
      await shot('comparar', `/proveedores/comparar?categoryId=${ids.flores}`);
      await shot('invitados', '/invitados');
      await shot('invitacion', `/invitados/${ids.household}`);
      await shot('invitacion-editar', `/invitados/familia?id=${ids.household}`);
      await shot('invitacion-nueva', '/invitados/familia');
      await shot('tareas', '/tareas');
      await shot('tarea', `/tareas/form?id=${ids.task}`);
      await shot('ajustes', '/ajustes');
      await shot('datos', '/ajustes/boda');
      await shot('equipo', '/ajustes/equipo');
      await shot('calendario', '/ajustes/calendario');
      await shot('rsvp', `/rsvp/${ids.token}`);
      expect(n).toBe(24);
    });
  }
}
