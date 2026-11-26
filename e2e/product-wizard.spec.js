import { test, expect } from './fixtures/app.js';

async function openPrices(page, app) {
  await app.loginSession();
  await page.goto('/catalogo/crear-producto');
  await page.getByLabel('Nombre del Producto *', { exact: true }).fill('Producto de prueba QA');
  await page.getByLabel('Categoría *', { exact: true }).selectOption('1');
  await page.getByRole('tab').nth(1).click();
  await expect(page.locator('#precio_base_input')).toBeVisible();
}

test('producto de bajo precio conserva retención al cambiar precios y navegar por pasos', async ({ page, app }) => {
  await openPrices(page, app);
  await page.locator('#costo_base_input').fill('500');
  await page.locator('#precio_base_input').fill('1000');
  await page.getByLabel('Seleccionar Retención', { exact: true }).selectOption('1');
  await expect(page.getByLabel('Porcentaje (%)', { exact: true })).toHaveValue('2.5');
  await expect(page.getByLabel('Porcentaje (%)', { exact: true })).toHaveAttribute('readonly', '');
  await expect(page.getByLabel('Tipo de Retención', { exact: true })).toBeDisabled();
  const card = page.locator('.card').filter({ has: page.locator('#producto-retencion') }).last();
  await card.getByRole('button', { name: 'Agregar', exact: true }).click();
  const assigned = page.getByRole('button', { name: 'Eliminar retención Retefuente compras de prueba', exact: true });
  await expect(assigned).toBeAttached();
  await page.locator('#precio_base_input').fill('500');
  await expect(assigned).toBeAttached();
  await page.getByRole('tab').nth(0).click();
  await page.getByRole('tab').nth(1).click();
  await expect(assigned).toBeAttached();
  expect(app.requests.filter(row => row.method === 'POST' && row.path === '/productos')).toHaveLength(0);
});

test('ReteIVA informa base IVA, mantiene tarifa de catálogo y enlaza la configuración', async ({ page, app }) => {
  await openPrices(page, app);
  await page.getByLabel('Seleccionar Retención', { exact: true }).selectOption('2');
  await expect(page.getByLabel('Porcentaje (%)', { exact: true })).toHaveValue('15');
  await expect(page.getByText('porcentaje del IVA, no del precio del producto', { exact: false })).toBeVisible();
  const link = page.getByRole('link', { name: 'Retenciones', exact: true });
  await expect(link).toHaveAttribute('href', '/configuracion/precios/retenciones');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(page.locator('#producto-retencion option[value="3"]')).toHaveCount(0);
});
