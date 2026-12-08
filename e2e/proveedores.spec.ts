import { backLink, button, choice, expect, field, group, heading, live, login, tab, test } from './support/fixtures';
import { seedPayment, seedVendor, seedWedding } from './support/seed';

test('1. Proveedores: agregar uno contratado con seña, ver cuánto resta y volver a la lista', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  await login(page);

  await tab(page, 'Proveedores').click();
  await expect(heading(page, 'Proveedores')).toBeVisible();
  await button(page, 'Agregar proveedor').click();

  await field(page, 'Nombre').fill('DJ Rulo');
  await choice(page, '¿Lo contrataron?', 'Sí').click();
  await field(page, 'Precio cotizado').fill('3.000');
  await choice(page, '¿Ya pagaron una seña?', 'Sí').click();
  await field(page, /^Monto de la seña/).fill('1.500');
  await button(page, 'Guardar').click();

  // Queda en el detalle del proveedor nuevo, con lo que resta pagar.
  await expect(page).toHaveURL(/\/proveedores\/[0-9a-f-]{36}$/);
  await expect(field(page, /^Resta pagar/)).toHaveText('US$ 1.500');
  await expect(button(page, /^Seña/)).toContainText(/US\$\s1\.500/);
  const [db] = await backend.as<{ total: string; paid: string; stage: string }>(
    'nico',
    `select v.total_amount as total, b.paid, v.stage from vendors v join vendor_balances b on b.vendor_id = v.id
     where v.wedding_id = $1 and v.name = 'DJ Rulo'`,
    [w],
  );
  expect(db).toEqual({ total: '3000.00', paid: '1500.00', stage: 'hired' });

  // Volver lleva a la lista, y el proveedor está ahí.
  await backLink(page).click();
  await expect(page).toHaveURL(/\/proveedores$/);
  await expect(button(page, /^DJ Rulo/)).toBeVisible();

  // Tocar la pestaña otra vez: sigue en la lista.
  await tab(page, 'Proveedores').click();
  await expect(page).toHaveURL(/\/proveedores$/);
  await expect(button(page, /^DJ Rulo/)).toBeVisible();
});

test('2. Desde el Inicio: un pago abre el detalle con flecha de volver a la lista de Proveedores', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  const v = await seedVendor(backend, w, { name: 'Catering Gourmet', quoted: 12000 });
  await seedPayment(backend, w, v, { amount: 3000, due: '2027-01-15', kind: 'deposit' });
  await login(page);

  await button(page, /^Catering Gourmet/).click();
  await expect(page).toHaveURL(/\/proveedores\/[0-9a-f-]{36}$/);
  await expect(heading(page, 'Catering Gourmet')).toBeVisible();
  await expect(backLink(page)).toBeVisible();

  await backLink(page).click();
  await expect(page).toHaveURL(/\/proveedores$/);
  await expect(heading(page, 'Proveedores')).toBeVisible();
  await expect(button(page, /^Catering Gourmet/)).toBeVisible();
});

test('3. Pagos: registrar, agendar y marcar pagado actualizan detalle, lista e Inicio sin recargar', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  await seedVendor(backend, w, { name: 'Foto Pérez', quoted: 3000 });
  await login(page);
  await tab(page, 'Proveedores').click();
  await button(page, /^Foto Pérez/).click();
  await expect(field(page, /^Resta pagar/)).toHaveText('US$ 3.000');

  // Registrar un pago (el primero es la seña).
  await button(page, 'Registrar pago').click();
  await expect(heading(page, 'Registrar la seña')).toBeVisible();
  await field(page, /^Monto/).fill('1000');
  await button(page, 'Guardar').click();
  await expect(field(page, /^Resta pagar/)).toHaveText('US$ 2.000');

  // Agendar el próximo: pendiente, con fecha.
  await button(page, 'Agendar próximo pago').click();
  await expect(heading(page, 'Agendar pago')).toBeVisible();
  await field(page, /^Monto/).fill('500');
  await field(page, 'Vence').fill('2027-03-01');
  await button(page, 'Guardar').click();
  await expect(button(page, /^Cuota/)).toContainText(/US\$\s500/);
  await expect(field(page, /^Resta pagar/)).toHaveText('US$ 2.000');

  // Marcarlo pagado: los números cambian al toque, aunque la base tarde 4 segundos en contestar.
  backend.delayReads = backend.delayWrites = 4000;
  await button(page, 'Marcar pagado').click();
  await expect(field(page, /^Resta pagar/)).toHaveText('US$ 1.500', { timeout: 1500 });
  backend.delayReads = backend.delayWrites = 0;

  // La lista y el Inicio, sin recargar la página.
  await backLink(page).click();
  await expect(live(page.getByRole('button', { name: /^Foto Pérez/ }))).toContainText(/Resta\s*US\$\s1\.500/);
  await tab(page, 'Inicio').click();
  await expect(group(page, 'Por pagar')).toContainText(/US\$\s1\.500/);
  await expect(group(page, 'Pagado')).toContainText(/US\$\s1\.500/);

  // La base termina de guardar cuando pasa la demora.
  await expect
    .poll(async () => (await backend.as('nico', `select paid, remaining from vendor_balances where wedding_id = $1`, [w]))[0], { timeout: 8000 })
    .toEqual({ paid: '1500.00', remaining: '1500.00' });
});
