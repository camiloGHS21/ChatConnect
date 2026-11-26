import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { createSsrLoader } from '../../test-utils/viteSsr.js';

let dom, loader, createRoot, root, container, httpClient, productoService, useConfiguracion, RetencionesConfigTab;
let get, patch;
const originalGlobals = new Map();
const reference = {
  id: 1, nombre: 'Compra de prueba', codigo: 'PRUEBA-PAGO', grupo: 'Renta', tipo: 'PORCENTAJE',
  porcentaje: 2.5, base_calculo: 'PAGO', base_minima_uvt: null,
  condicion: 'Según condición tributaria de las partes', norma: 'Norma de referencia de prueba',
  fuente_url: 'https://www.dian.gov.co/', seleccionable: true,
  verificado_en: '2026-11-10T00:00:00Z', estado: 'activo', total_productos: 3,
};
const catalog = [
  reference,
  { ...reference, id: 2, nombre: 'IVA de prueba', codigo: 'PRUEBA-IVA', grupo: 'IVA', porcentaje: 15, base_calculo: 'IVA' },
  { ...reference, id: 3, nombre: 'AIU de prueba', codigo: 'PRUEBA-AIU', porcentaje: 1, base_calculo: 'AIU', base_minima_uvt: 4 },
  { ...reference, id: 4, nombre: 'Regla especial de prueba', codigo: 'PRUEBA-ESPECIAL', grupo: 'Especial',
    porcentaje: null, base_calculo: 'ESPECIAL', seleccionable: false, fuente_url: 'javascript:alert(1)', verificado_en: null },
  { ...reference, id: 5, nombre: 'Sin tasa de prueba', porcentaje: null, seleccionable: true },
  { ...reference, id: 6, nombre: 'No seleccionable de prueba', seleccionable: false },
  { ...reference, id: 7, nombre: 'Cero explícito de prueba', porcentaje: 0, base_minima_uvt: 0 },
];

before(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    originalGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  ({ createRoot } = await import('react-dom/client'));
  loader = await createSsrLoader();
  ({ default: httpClient } = await loader.load('/src/helpers/httpClient.js'));
  ({ default: productoService } = await loader.load('/src/services/productoService.js'));
  ({ useConfiguracion } = await loader.load('/src/pages/configuracion/useConfiguracion.js'));
  ({ default: RetencionesConfigTab } = await loader.load('/src/pages/configuracion/components/RetencionesConfigTab.jsx'));
});

after(async () => {
  await loader?.close();
  dom?.window.close();
  for (const [key, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

beforeEach(t => {
  get = t.mock.method(httpClient, 'get', async () => ({ data: { retenciones: catalog } }));
  patch = t.mock.method(httpClient, 'patch', async (_url, data) => ({ data }));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

function Harness() {
  const config = useConfiguracion();
  const location = useLocation();
  return React.createElement(React.Fragment, null,
    React.createElement('output', { 'data-route': true }, `${config.activeMenu}/${config.activeTab}:${location.pathname}`),
    React.createElement('button', { type: 'button', onClick: () => config.handleSelectTab('retenciones') }, 'Abrir Retenciones'),
    config.notification.message && React.createElement('div', { role: 'alert' }, config.notification.message),
    config.loading ? React.createElement('div', { role: 'status' }, 'Cargando catálogo...') :
      React.createElement(RetencionesConfigTab, config.retencionesConfig));
}

const mount = async (path = '/configuracion/precios/retenciones') => {
  await act(async () => root.render(React.createElement(MemoryRouter, {
    initialEntries: [path], future: { v7_startTransition: true, v7_relativeSplatPath: true },
  }, React.createElement(Routes, null,
    React.createElement(Route, { path: '/configuracion/:seccion/:tab?', element: React.createElement(Harness) })))));
};
const rows = () => [...container.querySelectorAll('tbody tr')];
const row = name => rows().find(element => element.querySelector('th')?.textContent.includes(name));
const change = async (selector, value) => {
  const element = container.querySelector(selector);
  const prototype = element.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    element.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    element.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

for (const path of ['/configuracion/precios/retenciones', '/configuracion/retenciones']) {
  test(`resuelve ${path} en Precios / Retenciones y carga solo la API`, async () => {
    await mount(path);
    assert.equal(container.querySelector('[data-route]').textContent, `precios/retenciones:${path}`);
    assert.equal(get.mock.calls[0].arguments[0], '/productos/configuraciones/catalogos?empresa_id=1');
    assert.equal(rows().length, catalog.length);
    assert.equal(patch.mock.callCount(), 0);
  });
}

test('seleccionar el tab navega a la ruta canónica', async () => {
  await mount('/configuracion/precios/impuestos');
  await act(async () => container.querySelector('button').click());
  assert.equal(container.querySelector('[data-route]').textContent, 'precios/retenciones:/configuracion/precios/retenciones');
});

test('distingue pago, IVA, AIU, nulos, cero explícito y disponibilidad', async () => {
  await mount();
  assert.match(row('Compra').textContent, /2,5% del pago/);
  assert.match(row('Compra').querySelectorAll('td')[2].textContent, /Consultar norma/);
  assert.match(row('IVA de').textContent, /15% del IVA/);
  assert.match(row('AIU de').textContent, /1% sobre AIU/);
  assert.match(row('AIU de').textContent, /4 UVT/);
  assert.match(row('Regla especial').textContent, /Sin tasa plana/);
  assert.match(row('Sin tasa').textContent, /No seleccionable/);
  assert.match(row('No seleccionable').textContent, /No seleccionable/);
  assert.equal(row('Compra').querySelector('.badge').textContent, 'Seleccionable');
  assert.match(row('Cero explícito').textContent, /0% del pago/);
  assert.match(row('Cero explícito').textContent, /0 UVT/);
  assert.equal(row('Cero explícito').querySelector('.badge').textContent, 'Seleccionable');
  assert.match(row('Compra').textContent, /3/);
});

test('muestra condiciones, norma, fecha, fuente segura y límites del catálogo', async () => {
  await mount();
  const notice = container.querySelector('[role="alert"]').textContent;
  for (const text of ['bienes y servicios', 'No incluye todas', 'Nómina', 'exterior', 'CIIU', 'ReteICA', 'sin tasa plana', 'liquidación automática']) {
    assert.ok(notice.includes(text), text);
  }
  const payment = row('Compra');
  assert.ok(payment.textContent.includes(reference.condicion));
  assert.ok(payment.textContent.includes(reference.norma));
  assert.match(payment.textContent, /10\/11\/2026/);
  const link = payment.querySelector('a');
  assert.equal(link.href, reference.fuente_url);
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(row('Regla especial').querySelector('a'), null);
  assert.match(row('Regla especial').textContent, /Fuente no disponible/);
});

test('busca sin acentos por nombre, código, condición y norma; combina grupo de API', async () => {
  await mount();
  assert.deepEqual([...container.querySelectorAll('select option')].map(option => option.value), ['', 'Especial', 'IVA', 'Renta']);
  await change('#retenciones-buscar', 'prueba-iva');
  assert.equal(rows().length, 1);
  assert.ok(row('IVA de'));
  await change('#retenciones-grupo', 'Renta');
  assert.match(rows()[0].textContent, /No hay retenciones que coincidan/);
  await change('#retenciones-buscar', 'segun condicion');
  assert.equal(rows().length, 5);
  await change('#retenciones-grupo', '');
  await change('#retenciones-buscar', 'Norma de referencia');
  assert.equal(rows().length, catalog.length);
  await change('#retenciones-buscar', 'AIU de prueba');
  assert.equal(rows().length, 1);
});

test('muestra carga y catálogo vacío sin registros comerciales de respaldo', async () => {
  let resolve;
  get.mock.mockImplementation(() => new Promise(done => { resolve = done; }));
  await mount();
  assert.match(container.textContent, /Cargando catálogo/);
  await act(async () => resolve({ data: { retenciones: [] } }));
  assert.match(container.textContent, /No hay retenciones disponibles/);
  assert.equal(container.querySelectorAll('tbody input').length, 0);
  assert.equal(container.querySelectorAll('select option').length, 1);
});

test('tolera retenciones ausentes durante el despliegue del contrato', async () => {
  get.mock.mockImplementation(async () => ({ data: {} }));
  await mount();
  assert.match(container.textContent, /No hay retenciones disponibles/);
});

test('PATCH persiste estado, bloquea duplicados y no cambia la fila antes de confirmar', async () => {
  let resolve;
  patch.mock.mockImplementation(() => new Promise(done => { resolve = done; }));
  await mount();
  const input = row('Compra').querySelector('input');
  await act(async () => { input.click(); input.click(); });
  assert.equal(patch.mock.callCount(), 1);
  assert.deepEqual(patch.mock.calls[0].arguments, ['/productos/configuraciones/retenciones/1?empresa_id=1', { estado: 'inactivo' }]);
  assert.equal(input.checked, true);
  assert.ok([...container.querySelectorAll('tbody input')].every(element => element.disabled));
  assert.match(row('Compra').textContent, /Guardando/);
  await act(async () => resolve({ data: { ...reference, estado: 'inactivo' } }));
  assert.equal(input.checked, false);
  assert.equal(input.disabled, false);
  assert.match(container.textContent, /marcada como inactivo/);
  assert.equal(row('IVA de').querySelector('input').checked, true);
  patch.mock.mockImplementation(async () => ({ data: {} }));
  await act(async () => input.click());
  assert.equal(input.checked, true);
  assert.deepEqual(patch.mock.calls[1].arguments[1], { estado: 'activo' });
});

test('error de PATCH conserva estado, informa error y permite reintentar', async () => {
  patch.mock.mockImplementation(async () => { throw { response: { data: { message: ['No autorizado', 'Revisar permisos'] } } }; });
  await mount();
  const input = row('Compra').querySelector('input');
  await act(async () => input.click());
  assert.equal(input.checked, true);
  assert.equal(input.disabled, false);
  assert.match(container.textContent, /No autorizado. Revisar permisos/);
  patch.mock.mockImplementation(async () => { throw new Error('Network error'); });
  await act(async () => input.click());
  assert.match(container.textContent, /No se pudo actualizar la retención/);
  assert.equal(input.checked, true);
  patch.mock.mockImplementation(async (_url, data) => ({ data }));
  await act(async () => input.click());
  assert.equal(input.checked, false);
  assert.doesNotMatch(container.textContent, /No se pudo actualizar/);
});

test('error de carga muestra aviso sin inventar retenciones', async t => {
  t.mock.method(console, 'error', () => {});
  get.mock.mockImplementation(async () => { throw new Error('Network error'); });
  await mount();
  assert.match(container.textContent, /Error cargando catálogos de PostgreSQL/);
  assert.equal(container.querySelectorAll('tbody input').length, 0);
});

test('servicio admite empresa explícita y retorna la respuesta del PATCH', async () => {
  const result = await productoService.actualizarRetencion(9, { estado: 'activo' }, 27);
  assert.deepEqual(patch.mock.calls[0].arguments, ['/productos/configuraciones/retenciones/9?empresa_id=27', { estado: 'activo' }]);
  assert.deepEqual(result, { estado: 'activo' });
});
