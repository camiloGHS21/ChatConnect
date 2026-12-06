import { test, expect } from './fixtures/app.js';

const sessionKey = '_REBACK_AUTH_KEY_';
const credentials = { email: 'qa@example.test', password: 'clave-e2e-simulada' };
const requests = (app, method, path) => app.requests.filter(request => request.method === method && request.path === path);
const storedSession = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), sessionKey);
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function openAuthenticated(page, app, route) {
  await app.loginSession();
  await page.goto(route);
}

async function fillLogin(page) {
  await page.getByLabel('Correo Electrónico', { exact: true }).fill(credentials.email);
  // The production password label currently references a different id.
  await page.locator('#password-id').fill(credentials.password);
}

async function firstRetention(page, app) {
  await openAuthenticated(page, app, '/configuracion/precios/retenciones');
  const control = page.getByLabel(/^Estado de /).first();
  await expect(control).toBeVisible();
  await expect(control).toBeEnabled();
  const id = (await control.getAttribute('id')).replace('retencion-estado-', '');
  return { control, path: `/productos/configuraciones/retenciones/${id}`, checked: await control.isChecked() };
}

test('una ruta protegida sin sesión redirige al login sin consultar pedidos', async ({ page, app }) => {
  await page.goto('/pedidos');
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await expect(page.getByRole('heading', { name: 'Iniciar Sesión', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Iniciar Sesión', exact: true })).toBeEnabled();
  expect(requests(app, 'GET', '/pedido')).toHaveLength(0);
  expect(await storedSession(page)).toBeNull();
});

test('correo inválido y contraseña vacía muestran validaciones sin POST de login', async ({ page, app }) => {
  await page.goto('/auth/sign-in');
  await page.getByLabel('Correo Electrónico', { exact: true }).fill('correo-invalido');
  await page.locator('#password-id').fill('');
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click();
  await expect(page.getByText('Ingresa un correo electrónico válido', { exact: true })).toBeVisible();
  await expect(page.getByText('Por favor ingresa tu contraseña', { exact: true })).toBeVisible();
  expect(requests(app, 'POST', '/login')).toHaveLength(0);
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
});

test('login exitoso envía credenciales, persiste sesión y conserva acceso al recargar', async ({ page, app }) => {
  await page.goto('/auth/sign-in');
  await fillLogin(page);
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Panel de Control WhatsApp CRM', exact: true })).toBeVisible();
  expect(requests(app, 'POST', '/login')).toHaveLength(1);
  expect(requests(app, 'POST', '/login')[0].body).toEqual(credentials);
  const session = await storedSession(page);
  expect(session.token).toBeTruthy();
  expect(session.user).toBeTruthy();
  await page.reload();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Panel de Control WhatsApp CRM', exact: true })).toBeVisible();
  expect(await storedSession(page)).toEqual(session);
  expect(requests(app, 'POST', '/login')).toHaveLength(1);
});

test('credenciales rechazadas muestran el mensaje y permiten reintentar sin sesión', async ({ page, app }) => {
  app.overrides.set('POST /login', { status: 401, body: { error: 'Credenciales de prueba incorrectas' } });
  await page.goto('/auth/sign-in');
  await fillLogin(page);
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click();
  await expect(page.locator('.toast.bg-danger')).toContainText('Credenciales de prueba incorrectas');
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await expect(page.getByRole('button', { name: 'Iniciar Sesión', exact: true })).toBeEnabled();
  expect(await storedSession(page)).toBeNull();
  expect(requests(app, 'POST', '/login')).toHaveLength(1);
  app.overrides.delete('POST /login');
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(requests(app, 'POST', '/login')).toHaveLength(2);
});

const searchCases = [
  { name: 'catálogo', route: '/catalogo', path: '/productos', placeholder: 'Buscar producto...', key: 'td h5 a' },
  { name: 'clientes', route: '/clientes', path: '/clientes', placeholder: 'Buscar por nombre, WhatsApp, ciudad o coordenadas...', key: 'td:first-child .fw-semibold', empty: 'No se encontraron clientes registrados.' },
  { name: 'inventario', route: '/inventario', path: '/inventario', placeholder: 'Buscar SKU o producto...', key: 'td:first-child .fw-semibold', empty: 'No se encontraron productos con los criterios de búsqueda.' },
  { name: 'pedidos', route: '/pedidos', path: '/pedido', placeholder: 'Buscar pedido, cliente...', key: 'td:first-child button', empty: 'No se encontraron pedidos formalizados con los filtros aplicados.' },
];

for (const item of searchCases) {
  test(`búsqueda de ${item.name} filtra, muestra vacío y restaura filas sin volver al API`, async ({ page, app }) => {
    await openAuthenticated(page, app, item.route);
    const rows = page.locator('table tbody tr');
    const firstKey = rows.locator(item.key).first();
    await expect(firstKey).toBeVisible();
    const term = (await firstKey.innerText()).trim();
    expect(term).not.toBe('');
    const initialRows = await rows.count();
    const initialRequests = requests(app, 'GET', item.path).length;
    expect(initialRequests).toBeGreaterThan(0);
    const search = page.getByPlaceholder(item.placeholder, { exact: true });
    await search.fill(term.toUpperCase());
    await expect(rows.locator(item.key).first()).toHaveText(term);
    await expect(rows.filter({ hasNotText: new RegExp(escapeRegex(term), 'i') })).toHaveCount(0);
    await search.fill('__SIN_COINCIDENCIA_E2E_98A7__');
    if (item.empty) await expect(page.getByText(item.empty, { exact: true })).toBeVisible();
    else await expect(rows).toHaveCount(0);
    await search.clear();
    await expect(rows).toHaveCount(initialRows);
    await expect(rows.locator(item.key).first()).toHaveText(term);
    expect(requests(app, 'GET', item.path)).toHaveLength(initialRequests);
  });
}

test('inventario informa fallo del API y recargar recupera las existencias', async ({ page, app }) => {
  app.overrides.set('GET /inventario', { status: 500, body: { message: 'Inventario temporalmente no disponible' } });
  await openAuthenticated(page, app, '/inventario');
  await expect(page.getByRole('alert')).toContainText('No se pudieron obtener las existencias del inventario desde el servidor.');
  const reload = page.getByTitle('Recargar datos de la BD', { exact: true });
  await expect(reload).toBeEnabled();
  const before = requests(app, 'GET', '/inventario').length;
  app.overrides.delete('GET /inventario');
  await reload.click();
  await expect(page.getByTitle('Ajustar existencias físicas').first()).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(requests(app, 'GET', '/inventario')).toHaveLength(before + 1);
});

test('retenciones permite buscar, muestra vacío y restaura el catálogo', async ({ page, app }) => {
  await firstRetention(page, app);
  const rows = page.locator('table tbody tr');
  const name = (await rows.first().getByRole('rowheader').locator('div').innerText()).trim();
  const initialRows = await rows.count();
  const search = page.getByLabel('Buscar retención', { exact: true });
  await search.fill(name.toUpperCase());
  await expect(rows.first().getByRole('rowheader').locator('div')).toHaveText(name);
  await expect(rows.filter({ hasNotText: new RegExp(escapeRegex(name), 'i') })).toHaveCount(0);
  await search.fill('__RETENCION_INEXISTENTE_E2E_98A7__');
  await expect(page.getByText('No hay retenciones que coincidan con los filtros.', { exact: true })).toBeVisible();
  await search.clear();
  await expect(rows).toHaveCount(initialRows);
});

test('alternar retención confirma PATCH y cambia estado visible en ambos sentidos', async ({ page, app }) => {
  const { control, path, checked } = await firstRetention(page, app);
  await control.click();
  await expect(control).toBeChecked({ checked: !checked });
  await expect(page.locator('.alert-success')).toContainText(`marcada como ${checked ? 'inactivo' : 'activo'}`);
  await expect(control).toBeEnabled();
  expect(requests(app, 'PATCH', path)).toHaveLength(1);
  expect(requests(app, 'PATCH', path)[0].body).toEqual({ estado: checked ? 'inactivo' : 'activo' });
  await control.click();
  await expect(control).toBeChecked({ checked });
  await expect(page.locator('.alert-success')).toContainText(`marcada como ${checked ? 'activo' : 'inactivo'}`);
  expect(requests(app, 'PATCH', path)).toHaveLength(2);
});

test('retención rechazada conserva estado y permite reintentar tras el error', async ({ page, app }) => {
  const { control, path, checked } = await firstRetention(page, app);
  app.overrides.set(`PATCH ${path}`, { status: 500, body: { message: 'No se pudo guardar la retención de prueba' } });
  await control.click();
  await expect(page.locator('.alert-danger')).toContainText('No se pudo guardar la retención de prueba');
  await expect(control).toBeChecked({ checked });
  await expect(control).toBeEnabled();
  expect(requests(app, 'PATCH', path)).toHaveLength(1);
  expect(requests(app, 'PATCH', path)[0].body).toEqual({ estado: checked ? 'inactivo' : 'activo' });
  app.overrides.delete(`PATCH ${path}`);
  await control.click();
  await expect(control).toBeChecked({ checked: !checked });
  await expect(page.locator('.alert-success')).toBeVisible();
  await expect(page.locator('.alert-danger')).toHaveCount(0);
  expect(requests(app, 'PATCH', path)).toHaveLength(2);
});

test('guardar empresa envía datos editados y actualiza formulario y sesión', async ({ page, app }) => {
  await openAuthenticated(page, app, '/configuracion/empresa');
  const name = page.getByLabel('Nombre Comercial *', { exact: true });
  await expect(name).toBeVisible();
  await name.fill('Empresa funcional E2E');
  await page.getByLabel('Teléfono', { exact: true }).fill('6061234567');
  await page.getByRole('button', { name: 'Guardar Información de la Empresa', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Información de la empresa guardada correctamente.');
  await expect(name).toHaveValue('Empresa funcional E2E');
  expect(requests(app, 'PATCH', '/empresa/perfil')).toHaveLength(1);
  expect(requests(app, 'PATCH', '/empresa/perfil')[0].body).toEqual(expect.objectContaining({
    nombre_comercial: 'Empresa funcional E2E', telefono: '6061234567',
  }));
  await expect.poll(async () => (await storedSession(page))?.empresa?.nombre_comercial).toBe('Empresa funcional E2E');
  await expect(page.getByRole('button', { name: 'Guardar Información de la Empresa', exact: true })).toBeEnabled();
});

test('empresa rechazada conserva edición y sesión anterior sin confirmar éxito', async ({ page, app }) => {
  app.overrides.set('PATCH /empresa/perfil', { status: 500, body: { message: 'No se pudo guardar la empresa de prueba' } });
  await openAuthenticated(page, app, '/configuracion/empresa');
  const name = page.getByLabel('Nombre Comercial *', { exact: true });
  await expect(name).toBeVisible();
  const originalSession = await storedSession(page);
  await name.fill('Edición pendiente E2E');
  await page.getByRole('button', { name: 'Guardar Información de la Empresa', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo guardar la empresa de prueba');
  await expect(name).toHaveValue('Edición pendiente E2E');
  await expect(page.getByRole('button', { name: 'Guardar Información de la Empresa', exact: true })).toBeEnabled();
  await expect(page.locator('.alert-success')).toHaveCount(0);
  expect(await storedSession(page)).toEqual(originalSession);
  expect(requests(app, 'PATCH', '/empresa/perfil')).toHaveLength(1);
});

test('cliente nuevo valida nombre y WhatsApp en el modal sin crear registros', async ({ page, app }) => {
  await openAuthenticated(page, app, '/clientes');
  await page.getByRole('button', { name: 'Nuevo Cliente', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Guardar Cliente', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Por favor ingresa el nombre del cliente.');
  await dialog.getByPlaceholder('Ej: Carlos Alberto', { exact: true }).fill('Cliente sin contacto');
  await dialog.getByRole('button', { name: 'Guardar Cliente', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Por favor ingresa el número de WhatsApp para contacto.');
  expect(requests(app, 'POST', '/clientes')).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test('las tarjetas de pedidos muestran el total por estado que entrega el API', async ({ page, app }) => {
  await openAuthenticated(page, app, '/pedidos');
  const tarjetas = [
    ['Total Pendientes', '1'], ['Total Preparación', '0'], ['Total Despachados', '0'], ['Total Entregados', '1'],
  ];
  for (const [titulo, total] of tarjetas) {
    const tarjeta = page.locator('.card', { has: page.getByText(titulo, { exact: true }) }).first();
    await expect(tarjeta.locator('h4')).toHaveText(total);
  }
  await expect(page.getByText('Facturación Total', { exact: true })).toHaveCount(0);
});
