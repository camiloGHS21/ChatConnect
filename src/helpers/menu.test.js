import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createSsrLoader } from '../test-utils/viteSsr.js';

let ssr;
let menu;

before(async () => {
  ssr = await createSsrLoader();
  menu = await ssr.load('/src/helpers/menu.js');
});

after(async () => {
  await ssr.close();
});

test('getMenuItems devuelve los ítems del menú principal', () => {
  const items = menu.getMenuItems();
  assert.ok(Array.isArray(items));
  assert.equal(items.length, 8);
  assert.equal(items[0].key, 'menu-principal');
});

test('findMenuItem encuentra por key en el primer nivel y de forma recursiva', () => {
  const items = menu.getMenuItems();
  assert.equal(menu.findMenuItem(items, 'clientes').label, 'Clientes');
  assert.equal(menu.findMenuItem(items, 'config-geo').label, 'Ciudades');
  assert.equal(menu.findMenuItem(items, 'no-existe'), null);
  assert.equal(menu.findMenuItem(items, null), null);
});

test('getMenuItemFromURL resuelve coincidencia exacta', () => {
  const items = menu.getMenuItems();
  assert.equal(menu.getMenuItemFromURL(items, '/clientes').key, 'clientes');
  assert.equal(menu.getMenuItemFromURL(items, '/dashboard').key, 'dashboard');
});

test('getMenuItemFromURL resuelve rutas anidadas por prefijo y por children', () => {
  const items = menu.getMenuItems();
  assert.equal(menu.getMenuItemFromURL(items, '/catalogo/crear').key, 'productos');
  assert.equal(menu.getMenuItemFromURL(items, '/configuracion/precios').key, 'config-precios');
  assert.equal(menu.getMenuItemFromURL(items, '/ruta-inexistente'), undefined);
});

test('getMenuItemFromURL no confunde rutas raíz ni dashboard por prefijo', () => {
  const items = menu.getMenuItems();
  // "/dashboard-extra" no debe casar como si fuera el dashboard.
  assert.notEqual(menu.getMenuItemFromURL(items, '/dashboard-extra')?.key, 'dashboard');
});

test('findAllParent devuelve la cadena de padres de un ítem', () => {
  const items = menu.getMenuItems();
  assert.deepEqual(menu.findAllParent(items, { parentKey: 'configuracion' }), ['configuracion']);
  assert.deepEqual(menu.findAllParent(items, { parentKey: 'config-geo' }), ['config-geo', 'configuracion']);
  assert.deepEqual(menu.findAllParent(items, { parentKey: 'inexistente' }), []);
});

test('getMenuItems por rol: el asesor no ve Productos, Inventario ni Configuración; el administrador y los roles históricos sí', () => {
  const claves = (rol) => menu.getMenuItems(rol).map((i) => i.key);
  for (const oculto of ['configuracion', 'productos', 'inventario']) {
    assert.ok(!claves('asesor').includes(oculto), `el asesor no debe ver ${oculto}`);
    assert.ok(!claves('Asesor').includes(oculto));
    assert.ok(claves('administrador').includes(oculto));
  }
  assert.ok(claves('Administrador').includes('configuracion'));
  assert.ok(claves('usuario').includes('configuracion'));
  for (const visible of ['dashboard', 'clientes', 'pedidos', 'chat']) {
    assert.ok(claves('asesor').includes(visible), `el asesor sí debe ver ${visible}`);
  }
  assert.equal(menu.getMenuItems().length, 8, 'sin rol se conserva el menú completo');
});

test('Configuración incluye la sección Usuarios', () => {
  const config = menu.getMenuItems().find((i) => i.key === 'configuracion');
  assert.ok(config.children.some((c) => c.key === 'config-usuarios' && c.url === '/configuracion/usuarios'));
});
