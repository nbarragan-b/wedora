import { todayISO } from '../src/lib/dates';

import { button, choice, expect, field, group, heading, live, login, radio, tab, test, text } from './support/fixtures';
import { seedExchangeRate, seedPayment, seedVendor, seedWedding } from './support/seed';

/** Foto en dólares y flores en pesos, cada pago con su tipo de cambio; hoy el dólar está a 41,95 (venta BROU). */
async function twoCurrencies(backend: Parameters<typeof seedWedding>[0]) {
  const w = await seedWedding(backend);
  await backend.as('nico', `update weddings set budget_total = 30000 where id = $1`, [w]);
  await seedExchangeRate(backend, todayISO());
  const foto = await seedVendor(backend, w, { name: 'Foto Pérez', quoted: 3000, category: 'Foto y video' });
  await seedPayment(backend, w, foto, { amount: 1000, paid: '2026-11-20', kind: 'deposit', fx: 41 });
  const flores = await seedVendor(backend, w, { name: 'Flores del Prado', quoted: 84000, currency: 'UYU' });
  await seedPayment(backend, w, flores, { amount: 21000, paid: '2026-11-25', kind: 'deposit', fx: 40 });
  return w;
}

test('10. Monedas: separado por moneda, "En dólares" con el cambio de cada pago, y la elección queda guardada', async ({ page, backend }) => {
  await twoCurrencies(backend);
  await login(page);

  // Separado (por defecto): una línea por moneda, nada convertido.
  await expect(choice(page, 'Ver los totales', 'Separado')).toBeChecked();
  await expect(group(page, 'Comprometido')).toHaveText(/^Comprometido\s*US\$\s3\.000\s*\$\s84\.000\s*Incluye IVA$/);
  await expect(group(page, 'Pagado')).toHaveText(/^Pagado\s*US\$\s1\.000\s*\$\s21\.000$/);
  await expect(group(page, 'Por pagar')).toHaveText(/^Por pagar\s*US\$\s2\.000\s*\$\s63\.000$/);
  await expect(text(page, /^Pagado al cambio de cada pago/)).toHaveCount(0);
  // La barra del presupuesto sí convierte, y lo aclara: 1.000 + 21.000/40 pagado, 2.000 + 63.000/41,95 pendiente.
  await expect(text(page, /^US\$\s5\.027 de US\$\s30\.000 del presupuesto · aprox\., al cambio de hoy \(BROU 41,95\)$/)).toBeVisible();

  // En dólares: lo pagado al cambio de cada pago, lo pendiente al de hoy.
  await choice(page, 'Ver los totales', 'En dólares').click();
  await expect(group(page, 'Pagado')).toHaveText(/^Pagado\s*US\$\s1\.525$/);
  await expect(group(page, 'Por pagar')).toHaveText(/^Por pagar\s*US\$\s3\.502$/);
  await expect(group(page, 'Comprometido')).toContainText(/US\$\s5\.027/);
  await expect(text(page, 'Pagado al cambio de cada pago, pendiente al de hoy (BROU 41,95)')).toBeVisible();

  // En pesos: el dólar pagado a 41, lo que falta a 41,95.
  await choice(page, 'Ver los totales', 'En pesos').click();
  await expect(group(page, 'Pagado')).toHaveText(/^Pagado\s*\$\s62\.000$/);
  await expect(group(page, 'Por pagar')).toHaveText(/^Por pagar\s*\$\s146\.900$/);

  // Se guarda en el dispositivo, y Presupuesto usa la misma elección.
  await page.reload();
  await expect(heading(page, 'Inicio')).toBeVisible();
  await expect(choice(page, 'Ver los totales', 'En pesos')).toBeChecked();
  await tab(page, 'Proveedores').click();
  await radio(page, 'Presupuesto').click();
  await expect(choice(page, 'Ver los totales', 'En pesos')).toBeChecked();
  await choice(page, 'Ver los totales', 'Separado').click();
  // Por rubro, también separado: cada monto en su moneda.
  await expect(text(page, 'Por rubro')).toBeVisible();
  const foto = live(page.getByText('Foto y video', { exact: true })).locator('..');
  await expect(foto).toContainText(/Comprometido\s*US\$\s3\.000/);
});

test('10b. Monedas: con todo en una sola moneda no aparece el selector', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  await seedVendor(backend, w, { name: 'Foto Pérez', quoted: 3000 });
  await login(page);
  await expect(group(page, 'Comprometido')).toContainText(/US\$\s3\.000/);
  await expect(page.getByRole('radiogroup', { name: 'Ver los totales' })).toHaveCount(0);
});

test('11. Equivalente: la burbuja muestra el monto en la otra moneda al pasar el mouse', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  await backend.as('nico', `update weddings set fx_side = 'buy' where id = $1`, [w]);
  await seedExchangeRate(backend, todayISO());
  await seedVendor(backend, w, { name: 'DJ Rulo', quoted: 1500 });
  await login(page);
  await tab(page, 'Proveedores').click();

  // En la lista: el total, sin ningún equivalente al lado.
  const card = button(page, /^DJ Rulo/);
  await expect(card).not.toContainText('≈');
  await card.getByText(/^US\$\s1\.500$/).first().hover();
  await expect(page.getByRole('tooltip')).toHaveText(/^≈ \$\s61\.125 al dólar BROU de hoy \(40,75\)$/);

  // En el detalle: el monto que resta, con el equivalente también para el lector de pantalla.
  await card.click();
  const remaining = field(page, /^Resta pagar/);
  await expect(remaining).toHaveAccessibleName(/^Resta pagar US\$\s1\.500, aproximadamente \$\s61\.125 al dólar BROU de hoy \(40,75\)$/);
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await remaining.hover();
  await expect(page.getByRole('tooltip')).toHaveText(/^≈ \$\s61\.125 al dólar BROU de hoy \(40,75\)$/);
});

test('12. Pagos: el tipo de cambio de cada pago no se muestra y va en "Avanzado" solo si la moneda es otra', async ({ page, backend }) => {
  await twoCurrencies(backend);
  await login(page);
  await tab(page, 'Proveedores').click();

  // Proveedor en pesos (el presupuesto es en dólares): "Avanzado", plegado.
  await button(page, /^Flores del Prado/).click();
  await expect(button(page, /^Seña/)).not.toContainText(/41|40/);
  await button(page, 'Registrar pago').click();
  await expect(field(page, 'Tipo de cambio de este pago (pesos por dólar)')).toHaveCount(0);
  await button(page, 'Avanzado').click();
  await expect(field(page, 'Tipo de cambio de este pago (pesos por dólar)')).toBeVisible();
  await page.goBack();

  // Proveedor en dólares: no hay nada que convertir.
  await tab(page, 'Proveedores').click();
  await button(page, /^Foto Pérez/).click();
  await button(page, 'Registrar pago').click();
  await expect(heading(page, 'Registrar pago')).toBeVisible();
  await expect(button(page, 'Avanzado')).toHaveCount(0);
});
