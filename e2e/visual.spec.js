import { test, expect } from './fixtures/app.js';

const screens = [
  ['login', '/auth/sign-in', 'Iniciar Sesión', '#email-id'],
  ['dashboard', '/dashboard', 'Panel de Control WhatsApp CRM', '.apexcharts-svg'],
  ['clientes', '/clientes', 'Gestión de Clientes', 'tbody tr'],
  ['catalogo', '/catalogo', 'Catálogo de Productos', 'tbody tr'],
  ['crear-producto', '/catalogo/crear-producto', 'Crear Producto', '.ql-editor'],
  ['inventario', '/inventario', 'Control de Inventario', 'tbody tr'],
  ['pedidos', '/pedidos', 'Gestión de Pedidos', 'tbody tr'],
  ['chat', '/chat', 'Consola de WhatsApp', '.chat-messages'],
  ['empresa', '/configuracion/empresa', 'Información de la Empresa', '#empresa-nombre-comercial'],
  ['consecutivos', '/configuracion/consecutivos', 'Configuración de Consecutivos', 'tbody tr'],
  ['categorias', '/configuracion/inventario/categorias', 'Configuración de Inventario', 'tbody tr'],
  ['marcas', '/configuracion/inventario/marcas', 'Configuración de Inventario', 'tbody tr'],
  ['listas-precios', '/configuracion/precios/listas', 'Configuración de Precios e Impuestos', 'tbody tr'],
  ['impuestos', '/configuracion/precios/impuestos', 'Configuración de Precios e Impuestos', 'tbody tr'],
  ['retenciones', '/configuracion/precios/retenciones', 'Configuración de Precios e Impuestos', 'tbody tr'],
  ['ciudades', '/configuracion/geo', 'Código de Ciudades', 'table'],
  ['limpieza', '/configuracion/limpieza', 'Limpieza y Purga de Datos', '#switch-eliminar-todo'],
];

for (const [name, path, heading, ready] of screens) {
  test(`@visual ${name}: pantalla cargada y composición responsive`, async ({ page, app }, testInfo) => {
    if (name !== 'login') await app.loginSession();
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await expect(page.locator(ready).first()).toBeVisible();
    await expect(page.locator('.spinner-border')).toHaveCount(0);
    if (name !== 'login') {
      await expect(page.getByRole('button', { name: 'Alternar menú lateral', exact: true })).toBeVisible();
      await expect(page.locator('.main-nav')).toBeAttached();
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(image => image.decode().catch(() => {})));
    });
    // No oculta contenido ni corrige CSS: deja evidencia del diseño actual, incluidos defectos.
    const layout = await page.evaluate(() => {
      const width = window.innerWidth;
      const overflow = document.documentElement.scrollWidth - width;
      const offenders = [...document.querySelectorAll('body *')].filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.right > width + 2 && !element.closest('.main-nav, .table-responsive');
      }).slice(0, 12).map(element => ({ tag: element.tagName, class: String(element.className), text: element.textContent.trim().slice(0, 70) }));
      return { width, documentWidth: document.documentElement.scrollWidth, overflow, offenders };
    });
    await testInfo.attach('layout-responsive.json', { body: JSON.stringify(layout, null, 2), contentType: 'application/json' });
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
    expect.soft(layout.overflow, `Desbordamiento horizontal global: ${JSON.stringify(layout.offenders)}`).toBeLessThanOrEqual(2);
  });
}
