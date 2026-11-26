import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import { createFunctionalHarness, deferred, sessionKey } from '../../test-utils/functionalHarness.js';

let h;
let usePedidos;
let order;
let done;
let files;
let links;
const summary = { id: 41, numero_pedido: 'PED-041', cliente_nombre: 'Ana', estado: 'pendiente', total: 24000 };
const detail = { ...summary, items: [{ producto: 'Café tostado', cantidad: 2, precio_unitario: 12000, subtotal: 24000 }] };
const profile = { nombre_comercial: 'Café del Eje', razon_social: 'Café SAS', nit: '900123456-8' };
const initial = { token: 'test-token', user: { empresa_id: 1 }, empresa: { id: 1, nombre: 'Empresa en sesión' } };
function ExportProbe() {
  const p = usePedidos();
  return React.createElement('section', null,
    React.createElement('output', { id: 'export-orders' }, JSON.stringify(p.orders)),
    React.createElement('button', { onClick: async () => {
      try { await p.handleExport(order, 'excel'); } finally { done.resolve(); }
    } }, 'Exportar Excel'));
}
const mount = () => h.render(h.wrap(React.createElement(ExportProbe), { route: '/pedidos' }));
const exportExcel = () => act(async () => {
  h.button('Exportar Excel').click();
  await done.promise;
});
const workbook = async () => {
  assert.equal(files.length, 1);
  assert.equal(files[0].type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const wb = new ExcelJS.Workbook();
  await act(async () => { await wb.xlsx.load(await files[0].arrayBuffer()); });
  return wb;
};

before(async () => {
  h = await createFunctionalHarness();
  ({ usePedidos } = await h.load('/src/pages/pedidos/usePedidos.js'));
});
beforeEach((t) => {
  h.begin(t);
  order = structuredClone(summary);
  done = deferred(); files = []; links = [];
  localStorage.setItem(sessionKey, JSON.stringify(initial));
  t.mock.method(h.http, 'get', async (url) => {
    if (url === '/pedido?empresa_id=1') return { data: [summary] };
    if (url === '/pedido/kpis?empresa_id=1') return { data: {} };
    if (url === '/pedido/41?empresa_id=1') return { data: detail };
    if (url === '/empresa/perfil?empresa_id=1') return { data: profile };
    assert.fail(`Unexpected GET ${url}`);
  });
  t.mock.method(URL, 'createObjectURL', (blob) => { files.push(blob); return 'blob:http://localhost/pedido'; });
  t.mock.method(URL, 'revokeObjectURL', () => {});
  t.mock.method(window.HTMLAnchorElement.prototype, 'click', function () {
    links.push({ href: this.href, filename: this.download });
  });
});
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('exportar completa ítems y perfil por API, genera XLSX legible y confirma descarga', { timeout: 10000 }, async () => {
  await mount();
  await exportExcel();
  const wb = await workbook();
  const sheet = wb.getWorksheet('Pedido');
  assert.equal(wb.creator, 'Café del Eje');
  assert.equal(sheet.getCell('A2').value, 'Café del Eje');
  assert.equal(sheet.getCell('A3').value, 'Razón social: Café SAS');
  assert.equal(sheet.getCell('A15').value, 'Café tostado');
  assert.equal(sheet.getCell('C15').value, 2);
  assert.equal(sheet.getCell('D15').value, 12000);
  assert.equal(sheet.getCell('E16').value, 24000);
  assert.deepEqual(links, [{ href: 'blob:http://localhost/pedido', filename: 'Pedido_PED-041.xlsx' }]);
  assert.match(h.query('.toast.bg-success').textContent, /Pedido PED-041 descargado en Excel/);
  assert.deepEqual(h.read('#export-orders'), [summary]);
  assert.deepEqual(h.http.get.mock.calls.map((call) => call.arguments[0]), [
    '/pedido?empresa_id=1', '/pedido/kpis?empresa_id=1', '/pedido/41?empresa_id=1', '/empresa/perfil?empresa_id=1',
  ]);
});

test('si pedido ya tiene ítems no vuelve a consultar detalle antes de exportar', { timeout: 10000 }, async () => {
  order = structuredClone(detail);
  await mount();
  await exportExcel();
  const wb = await workbook();
  assert.equal(wb.getWorksheet('Pedido').getCell('A15').value, 'Café tostado');
  assert.equal(h.http.get.mock.calls.some((call) => call.arguments[0].startsWith('/pedido/41?')), false);
  assert.match(h.query('.toast.bg-success').textContent, /descargado en Excel/);
});

test('si perfil empresarial falla exporta usando la empresa de sesión y mantiene éxito', { timeout: 10000 }, async (t) => {
  t.mock.method(console, 'warn', () => {});
  order = structuredClone(detail);
  await mount();
  t.mock.method(h.http, 'get', async () => { throw new Error('Perfil no disponible'); });
  await exportExcel();
  const wb = await workbook();
  assert.equal(wb.creator, 'Empresa en sesión');
  assert.equal(wb.getWorksheet('Pedido').getCell('A2').value, 'Empresa en sesión');
  assert.equal(links.length, 1);
  assert.ok(h.query('.toast.bg-success'));
});

test('fallo al preparar descarga muestra error, no confirma éxito y conserva lista', { timeout: 10000 }, async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(URL, 'createObjectURL', () => { throw new Error('Descarga bloqueada'); });
  order = structuredClone(detail);
  await mount();
  await exportExcel();
  assert.equal(links.length, 0);
  assert.equal(document.querySelector('.toast.bg-success'), null);
  assert.match(h.query('.toast.bg-danger').textContent, /No se pudo generar el archivo: Descarga bloqueada/);
  assert.deepEqual(h.read('#export-orders'), [summary]);
});
