import type { Backend } from './support/backend';
import { backLink, button, choice, expect, field, group, heading, live, login, tab, test, text } from './support/fixtures';
import { seedItems, seedVendor, seedWedding } from './support/seed';

/** Tres fotógrafos cotizando, cada uno con lo que incluye (en distinto orden y con distintas palabras). */
async function threeQuotes(backend: Backend) {
  const w = await seedWedding(backend);
  const ana = await seedVendor(backend, w, { name: 'Foto Ana', stage: 'quoting', quoted: 3200, category: 'Foto y video', rating: 5 });
  const luz = await seedVendor(backend, w, { name: 'Luz Estudio', stage: 'quoting', quoted: 2800, category: 'Foto y video', rating: 3 });
  const mar = await seedVendor(backend, w, { name: 'Mar Films', stage: 'quoting', quoted: 3500, category: 'Foto y video', notes: 'Incluye pre boda' });
  await seedItems(backend, ana, [['Horas de cobertura', true], ['Drone', true], ['Álbum impreso', false]]);
  await seedItems(backend, luz, [['drone', false], ['Horas de cobertura', true]]);
  await seedItems(backend, mar, [['Album impreso', true]]);
  await backend.as('nico', `update vendors set quote_valid_until = '2026-01-31', deposit_required = '30% al reservar' where id = $1`, [mar]);
  return { w, ana, luz, mar };
}

const stages = (backend: Backend, w: string) =>
  backend.as<{ name: string; stage: string }>('nico', `select name, stage from vendors where wedding_id = $1 order by name`, [w]);

test('14. Comparar: tres presupuestos, la tabla alinea los ítems y "Elegir este" resuelve el rubro (los demás se quedan)', async ({ page, backend }) => {
  const { w } = await threeQuotes(backend);
  await login(page);

  // El presupuesto de Mar Films ya venció.
  await tab(page, 'Proveedores').click();
  await expect(button(page, /^Mar Films/)).toContainText('Presupuesto vencido');
  await button(page, 'Comparar').click();
  await expect(heading(page, 'Comparar foto y video')).toBeVisible();

  // Una columna por proveedor; destacados.
  for (const name of ['Foto Ana', 'Luz Estudio', 'Mar Films']) await expect(group(page, name)).toBeVisible();
  await expect(group(page, 'Luz Estudio')).toContainText('Más barato');
  await expect(group(page, 'Foto Ana')).toContainText('Mejor valorado');
  await expect(group(page, 'Mar Films')).toContainText('Venció el');
  await expect(group(page, 'Mar Films')).toContainText('30% al reservar');

  // Cada ítem en una sola fila, a la misma altura en todas las columnas: ✓, ✗ o "—" si no lo mencionó.
  const expected: [string, string[]][] = [
    ['Horas de cobertura', ['incluye', 'incluye', 'no lo menciona']],
    ['Drone', ['incluye', 'no incluye', 'no lo menciona']],
    ['Álbum impreso', ['no incluye', 'no lo menciona', 'incluye']],
  ];
  for (const [item, said] of expected) {
    const label = (await live(page.getByText(item, { exact: true })).boundingBox())!;
    for (const [i, name] of ['Foto Ana', 'Luz Estudio', 'Mar Films'].entries()) {
      const cell = group(page, name).getByLabel(`${item}: ${said[i]}`);
      await expect(cell).toBeVisible();
      const box = (await cell.boundingBox())!;
      expect(Math.abs(box.y + box.height / 2 - (label.y + label.height / 2))).toBeLessThanOrEqual(4);
    }
  }

  // Elegir uno: queda contratado. Los demás, solo si confirman.
  await group(page, 'Foto Ana').getByRole('button', { name: 'Elegir este' }).click();
  await expect(text(page, 'Eligieron a Foto Ana')).toBeVisible();
  await expect(text(page, '¿Los otros 2 (Luz Estudio, Mar Films) pasan a “Descartado”?')).toBeVisible();
  await button(page, 'No, dejarlos').click();
  await expect(heading(page, 'Foto Ana')).toBeVisible();
  expect(await stages(backend, w)).toEqual([
    { name: 'Foto Ana', stage: 'hired' },
    { name: 'Luz Estudio', stage: 'quoting' },
    { name: 'Mar Films', stage: 'quoting' },
  ]);

  // El rubro queda resuelto en "Qué falta".
  await tab(page, 'Inicio').click();
  await expect(text(page, 'Qué falta contratar')).toBeVisible();
  await expect(button(page, /^Foto y video/)).toHaveCount(0);
});

test('15. Comparar: al elegir y confirmar, los demás del rubro pasan a Descartado', async ({ page, backend }) => {
  const { w } = await threeQuotes(backend);
  await login(page);

  // Desde "Qué falta", con dos o más cotizando: "Comparar presupuestos".
  await button(page, /^Foto y video/).click();
  await button(page, 'Comparar presupuestos').click();
  await group(page, 'Luz Estudio').getByRole('button', { name: 'Elegir este' }).click();
  await button(page, 'Sí').click();
  await expect(heading(page, 'Luz Estudio')).toBeVisible();
  await expect
    .poll(() => stages(backend, w))
    .toEqual([
      { name: 'Foto Ana', stage: 'discarded' },
      { name: 'Luz Estudio', stage: 'hired' },
      { name: 'Mar Films', stage: 'discarded' },
    ]);
  await backLink(page).click();
  await expect(button(page, /^Foto Ana/)).toContainText('Descartado');
});

test('16. Presupuesto: por persona, qué incluye, estrellas y el PDF adjunto', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  await login(page);
  await tab(page, 'Proveedores').click();
  await button(page, 'Agregar proveedor').click();

  await field(page, 'Nombre').fill('Catering Sur');
  await choice(page, 'Rubro', 'Catering').click();
  await choice(page, '¿Cómo cobra?', 'Por persona').click();
  await field(page, 'Precio por persona').fill('50');
  await expect(choice(page, 'Calcular con', 'Previstos (220)')).toBeChecked();
  await expect(text(page, /^US\$\s50 × 220 personas = US\$\s11\.000$/)).toBeVisible();

  // Qué incluye: una sugerencia del rubro y un ítem propio que no incluye.
  await button(page, '+ Recepción').click();
  await button(page, 'Agregar ítem').click();
  await field(page, 'Ítem 2').fill('Torta');
  await page.getByRole('switch', { name: 'Incluye Torta' }).click();
  await expect(text(page, 'No incluye')).toBeVisible();
  await page.getByRole('radio', { name: '4 estrellas' }).click();
  await field(page, 'Seña requerida').fill('30% al reservar');

  // El PDF del presupuesto: se elige ahora y se sube al guardar.
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Adjuntar el presupuesto (PDF o foto)').click();
  await (await chooser).setFiles({ name: 'presupuesto-catering.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 e2e') });
  await expect(text(page, 'presupuesto-catering.pdf')).toBeVisible();
  await button(page, 'Guardar').click();

  await expect(heading(page, 'Catering Sur')).toBeVisible();
  await expect(text(page, /^Por persona: US\$\s50 × 220 personas \(previstas\)$/)).toBeVisible();
  await expect(page.getByLabel('Recepción: incluye')).toBeVisible();
  await expect(page.getByLabel('Torta: no incluye')).toBeVisible();
  await expect(page.getByLabel('4 de 5 estrellas')).toBeVisible();
  await expect(button(page, 'Ver presupuesto-catering.pdf')).toBeVisible();

  const [v] = await backend.as<{ id: string; quoted: string; guests: number; rating: number }>(
    'nico',
    `select id, quoted_amount as quoted, priced_guests as guests, rating from vendors where wedding_id = $1`,
    [w],
  );
  expect(v).toMatchObject({ quoted: '11000.00', guests: 220, rating: 4 });
  expect(backend.uploads).toEqual([expect.stringMatching(new RegExp(`^wedding-files/${w}/presupuestos/${v.id}/\\d+-presupuesto-catering\\.pdf$`))]);
  const files = await backend.as<{ name: string }>('nico', `select name from vendor_files where vendor_id = $1`, [v.id]);
  expect(files).toEqual([{ name: 'presupuesto-catering.pdf' }]);

  // Si cambian los invitados previstos, el total cambia solo.
  await tab(page, 'Inicio').click();
  await button(page, 'Ajustes').click();
  await button(page, /^Datos de la boda/).click();
  await field(page, 'Invitados previstos').fill('250');
  await button(page, 'Guardar').click();
  await expect(heading(page, 'Ajustes')).toBeVisible();
  await backLink(page).click();
  await tab(page, 'Proveedores').click();
  await button(page, /^Catering Sur/).click();
  await expect(field(page, /^Resta pagar/)).toHaveText(/US\$\s12\.500/);
  await expect(text(page, /^Por persona: US\$\s50 × 250 personas \(previstas\)$/)).toBeVisible();
});
