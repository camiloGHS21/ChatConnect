import { test, expect } from './fixtures/app.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('un producto nuevo empieza vacío y la primera foto subida es la principal y viaja completa', async ({ page, app }) => {
  await app.loginSession();
  app.overrides.set('POST /productos', { status: 201, body: { success: true, producto: { id: 9, meta_sync_status: 'error' } } });
  await page.goto('/catalogo/crear-producto');
  const nombre = page.getByLabel('Nombre del Producto *', { exact: true });
  await expect(page.getByLabel('Categoría *', { exact: true }).locator('option')).not.toHaveCount(1);
  await expect(nombre).toHaveValue('');
  await expect(page.getByLabel('Categoría *', { exact: true })).toHaveValue('');
  await nombre.fill('Producto con foto');
  await page.getByLabel('Categoría *', { exact: true }).selectOption('1');
  await page.getByRole('tab').nth(1).click();
  await expect(page.locator('#precio_base_input')).toHaveValue('0');
  await page.locator('#precio_base_input').fill('1000');
  await page.getByRole('tab').nth(3).click();
  const imagenes = page.getByRole('button', { name: 'Eliminar imagen', exact: true });
  await expect(page.getByText('Imágenes Cargadas en la Galería (0)', { exact: true })).toBeVisible();
  await expect(page.getByText('imagen de demostración', { exact: false })).toHaveCount(0);

  await page.getByLabel('Seleccionar archivos', { exact: true }).setInputFiles({ name: 'mi-foto.png', mimeType: 'image/png', buffer: PNG });

  await expect(imagenes).toHaveCount(1);
  await expect(page.getByText('Foto de Portada', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'mi-foto.webp', exact: true })).toHaveAttribute('src', /^data:image\//);

  await page.getByRole('tab').nth(4).click();
  await page.getByRole('button', { name: /Guardar/ }).click();
  await expect(page.getByText('El producto no se envió al catálogo de WhatsApp', { exact: false })).toBeVisible();
  await expect(page.getByText('Enviado a Meta', { exact: true })).toHaveCount(0);

  const enviado = app.requests.find((r) => r.method === 'POST' && r.path === '/productos').body;
  expect(enviado.imagenes).toHaveLength(1);
  expect(enviado.imagenes[0].principal).toBe(true);
  expect(enviado.imagenes[0].url).toMatch(/^data:image\/(webp|png);base64,/);
  for (const lista of ['referencias', 'codigos_barras', 'proveedores', 'variantes', 'atributos_asignados']) {
    expect(enviado[lista], lista).toEqual([]);
  }
  expect(enviado.existencia_inicial).toBe(0);
});

test('editar un producto no hereda valores de ejemplo ni el código de uno nuevo', async ({ page, app }) => {
  await app.loginSession();
  const producto = {
    id: 1, codigo_interno: 'REAL-77', nombre: 'Producto guardado', categoria_id: 1, medida_id: '', precio_base: 5000,
    precio_impuesto: 5000, costo_base: 3000, costo_impuesto: 3000, variantes: [], imagenes: [], atributos_asignados: [],
  };
  app.overrides.set('GET /productos/1', { body: producto });
  app.overrides.set('PUT /productos/1', { body: producto });
  await page.goto('/catalogo/crear-producto?id=1');
  await expect(page.getByLabel('Nombre del Producto *', { exact: true })).toHaveValue('Producto guardado');
  for (let paso = 1; paso < 5; paso++) await page.getByRole('button', { name: 'Siguiente Paso' }).click();
  await page.getByRole('button', { name: 'Guardar Cambios' }).click();
  await expect(page.getByText('¡Producto Actualizado Exitosamente!', { exact: true })).toBeVisible();

  const enviado = app.requests.find((r) => r.method === 'PUT' && r.path === '/productos/1').body;
  expect(enviado.codigo_interno).toBe('REAL-77');
  expect(enviado).toMatchObject({ descripcion_corta: '', presentacion: '', usos: '', etiquetas: [], referencias: [], proveedores: [] });
  expect(app.requests.filter((r) => r.path === '/productos/siguiente-codigo')).toHaveLength(0);
});

test('el catálogo muestra el motivo cuando un producto no se puede sincronizar con WhatsApp', async ({ page, app }) => {
  await app.loginSession();
  app.overrides.set('POST /productos/1/sync-meta', { status: 201, body: { success: false, error: 'La imagen no tiene una dirección pública.' } });
  await page.goto('/catalogo');
  await page.getByRole('button', { name: /Sincronizar/ }).first().click();
  await expect(page.getByRole('alert').filter({ hasText: 'La imagen no tiene una dirección pública.' })).toBeVisible();
  await expect(page.getByText('sincronizado con Meta WhatsApp', { exact: false })).toHaveCount(0);
});
