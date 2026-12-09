import { test, expect } from './fixtures/app.js';

const envios = (app) => app.requests.filter((r) => r.method === 'POST' && r.path === '/pedido');
const esMovil = (page) => page.viewportSize().width < 992;

/** En celular la venta es otra pantalla: se abre desde la barra «Ver venta». */
const verVenta = async (page) => {
  if (esMovil(page)) await page.getByRole('button', { name: /^Ver venta/ }).click();
};

test('desde pedidos se crea un pedido con el buscador inteligente y se envía al backend', async ({ page, app }) => {
  await app.loginSession();
  await page.goto('/pedidos');
  await page.getByRole('link', { name: 'Nuevo pedido', exact: true }).click();
  await expect(page).toHaveURL(/\/pedidos\/nuevo$/);
  await expect(page.getByRole('button', { name: 'Agregar Taladro QA' })).toBeDisabled();

  const buscador = page.getByRole('combobox', { name: 'Buscar productos' });
  await page.keyboard.press('F2');
  await expect(buscador).toBeFocused();
  await buscador.fill('7700000000011');
  await buscador.press('Enter');
  // En celular una tarjeta ya agregada cambia «+» por los pasos de cantidad.
  await page.getByRole('button', { name: esMovil(page) ? 'Sumar una unidad de Martillo QA' : 'Agregar Martillo QA' }).click();

  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.getByText('En venta ×2', { exact: true })).toBeVisible();
  await verVenta(page);
  await expect(page.getByTestId('total-pagar')).toHaveText('$107.100');

  await page.getByRole('button', { name: 'Descuento', exact: true }).click();
  await page.getByLabel('Porcentaje de descuento').fill('10');
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(page.getByTestId('total-pagar')).toHaveText('$96.390');

  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await page.getByRole('button', { name: 'Confirmar cobro', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('QA-PED-003');
  await page.getByRole('dialog').getByRole('button', { name: 'Nuevo pedido', exact: true }).click();
  if (esMovil(page)) await expect(page.getByRole('button', { name: /^Ver venta/ })).toHaveCount(0);
  else await expect(page.getByTestId('total-pagar')).toHaveText('$0');

  expect(envios(app)).toHaveLength(1);
  expect(envios(app)[0].body).toMatchObject({
    cliente_id: null, estado: 'confirmado', descuento_porcentaje: 10, tipo_entrega: 'tienda',
    items: [{ producto_id: 1, cantidad: 2 }],
  });
});

test('categorías, subcategorías y selección de atributos antes de agregar', async ({ page, app }) => {
  await app.loginSession();
  await page.goto('/pedidos/nuevo');
  await expect(page.getByRole('button', { name: /Pinturas QA/ })).toBeVisible();
  await page.getByRole('group', { name: 'Categorías' }).getByRole('button', { name: /Herramientas QA/ }).click();
  await page.getByRole('button', { name: /^Medición QA/ }).click();
  await expect(page.getByRole('button', { name: 'Agregar Martillo QA' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Agregar Guantes QA' }).click();
  const selector = page.getByRole('dialog');
  await expect(selector.getByRole('button', { name: 'Elige Talla' })).toBeDisabled();
  await expect(selector.getByRole('button', { name: 'L', exact: true })).toBeDisabled();
  await selector.getByRole('button', { name: 'M', exact: true }).click();
  await selector.getByRole('button', { name: 'Azul', exact: true }).click();
  await selector.getByRole('button', { name: 'Una unidad más' }).click();
  await selector.getByRole('button', { name: /^Agregar ·/ }).click();
  await verVenta(page);
  await expect(page.getByText('M · Azul', { exact: true })).toBeVisible();
  await expect(page.getByTestId('total-pagar')).toHaveText('$23.800');

  await page.getByRole('button', { name: 'En espera', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Pedido en espera');
  expect(envios(app)[0].body).toMatchObject({
    estado: 'pendiente', items: [{ producto_id: 3, cantidad: 2, variante_id: 301, componentes: [42] }],
  });
});

test('los nombres largos de las categorías no se parten a media palabra', async ({ page, app }) => {
  await app.loginSession();
  const nombres = ['Herramientas', 'Electrodomésticos', 'Refrigeración', 'Ferretería general'];
  app.overrides.set('GET /pedido/categorias', {
    body: nombres.map((nombre, i) => ({ id: i + 1, nombre, icono: null, imagen: null, subcategorias: [] })),
  });
  await page.goto('/pedidos/nuevo');
  const grupo = page.getByRole('group', { name: 'Categorías' });
  await expect(grupo.getByRole('button', { name: /Electrodomésticos/ })).toBeVisible();

  const partidas = await grupo.locator('.np-categoria-nombre').evaluateAll(async (elementos) => {
    await document.fonts.ready;
    return elementos.flatMap((elemento) => [...elemento.textContent.matchAll(/\S+/g)]
      .filter((palabra) => {
        const rango = document.createRange();
        rango.setStart(elemento.firstChild, palabra.index);
        rango.setEnd(elemento.firstChild, palabra.index + palabra[0].length);
        return new Set([...rango.getClientRects()].map((r) => Math.round(r.top))).size > 1;
      })
      .map((palabra) => palabra[0]));
  });
  expect(partidas).toEqual([]);
});
