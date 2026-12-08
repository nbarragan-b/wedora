import type { Page } from '@playwright/test';

import { backLink, button, choice, expect, field, heading, live, login, radio, tab, test, text } from './support/fixtures';
import { seedWedding } from './support/seed';

/** Despliega un rubro de "Qué falta" (si ya estaba desplegado, lo deja así). */
async function expand(page: Page, name: string) {
  await expect(heading(page, 'Inicio')).toBeVisible();
  const row = live(page.locator('[aria-expanded]').filter({ hasText: name }));
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
}

test('4. Rubros: uno nuevo aparece en "Qué falta" y sus tres opciones funcionan', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  await login(page);

  // Crear dos rubros que hacen falta.
  await tab(page, 'Proveedores').click();
  await radio(page, 'Rubros').click();
  for (const name of ['Fotomatón', 'Cotillón']) {
    await button(page, 'Agregar rubro').click();
    await expect(heading(page, 'Nuevo rubro')).toBeVisible();
    await field(page, 'Nombre').fill(name);
    await expect(choice(page, '¿Les hace falta?', 'Hace falta')).toBeChecked();
    await button(page, 'Guardar').click();
    await expect(button(page, new RegExp(`^${name}\\s*Falta`))).toBeVisible();
  }

  // Aparecen en "Qué falta" del Inicio.
  await tab(page, 'Inicio').click();
  await expect(text(page, 'Qué falta contratar')).toBeVisible();
  await expect(button(page, /^Fotomatón/)).toBeVisible();
  await expect(button(page, /^Cotillón/)).toBeVisible();

  // 1) Agregar proveedor: el formulario llega con el rubro elegido; la flecha vuelve a la lista de Proveedores.
  await expand(page, 'Fotomatón');
  await button(page, 'Agregar proveedor').click();
  await expect(heading(page, 'Nuevo proveedor')).toBeVisible();
  await expect(choice(page, 'Rubro', 'Fotomatón')).toBeChecked();
  await backLink(page).click();
  await expect(heading(page, 'Proveedores')).toBeVisible();

  // 2) Lo resolvemos nosotros: gasto propio en ese rubro, y sale de "Qué falta".
  await tab(page, 'Inicio').click();
  await expand(page, 'Fotomatón');
  await button(page, 'Lo resolvemos nosotros').click();
  await expect(heading(page, 'Lo resolvemos nosotros')).toBeVisible();
  await field(page, 'Qué es').fill('Cabina armada por los primos');
  await field(page, 'Costo').fill('300');
  await button(page, 'Guardar').click();
  await expect(heading(page, 'Cabina armada por los primos')).toBeVisible();
  await expect(text(page, 'Lo resolvemos nosotros')).toBeVisible();
  await tab(page, 'Inicio').click();
  await expect(heading(page, 'Inicio')).toBeVisible();
  await expect(button(page, /^Fotomatón/)).toHaveCount(0);

  // 3) No lo necesitamos: sale de la lista al toque.
  await expand(page, 'Cotillón');
  await button(page, 'No lo necesitamos').click();
  await expect(button(page, /^Cotillón/)).toHaveCount(0);

  const rows = await backend.as<{ name: string; need: string; missing: boolean; resolved: boolean }>(
    'nico',
    `select name, need, missing, resolved from category_status where wedding_id = $1 and name in ('Fotomatón', 'Cotillón') order by name`,
    [w],
  );
  expect(rows).toEqual([
    { name: 'Cotillón', need: 'not_needed', missing: false, resolved: false },
    { name: 'Fotomatón', need: 'needed', missing: false, resolved: true },
  ]);
});
