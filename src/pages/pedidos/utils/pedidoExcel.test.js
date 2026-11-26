import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPedidoWorkbook } from './pedidoExcel.js';

const pedido = {
  id: 1,
  numero_pedido: 'PED-001',
  cliente_nombre: 'Cliente Prueba',
  estado: 'pendiente',
  tipo_entrega: 'domicilio',
  total: 100000,
  items: [],
};

const empresa = {
  nombre_comercial: 'Ferretería Central',
  razon_social: 'Ferretería Central SAS',
  nit: '900123456-7',
  direccion: 'Carrera 7 # 10-20',
  ciudad: 'Pereira',
  departamento: 'Risaralda',
};

test('el Excel incluye identidad legal y ubicación de la empresa', async () => {
  const workbook = await buildPedidoWorkbook(pedido, empresa);
  const sheet = workbook.getWorksheet('Pedido');

  assert.equal(workbook.creator, 'Ferretería Central');
  assert.equal(sheet.getCell('A2').value, 'Ferretería Central');
  assert.equal(sheet.getCell('A3').value, 'Razón social: Ferretería Central SAS');
  assert.equal(sheet.getCell('A4').value, 'NIT: 900123456-7');
  assert.equal(sheet.getCell('A5').value, 'Dirección: Carrera 7 # 10-20, Pereira, Risaralda');
  assert.match(sheet.getCell('A7').value, /Cliente/);
});

test('el Excel usa marcadores seguros si faltan datos empresariales', async () => {
  const workbook = await buildPedidoWorkbook(pedido);
  const sheet = workbook.getWorksheet('Pedido');
  assert.equal(sheet.getCell('A2').value, 'Empresa');
  assert.equal(sheet.getCell('A3').value, 'Razón social: —');
  assert.equal(sheet.getCell('A4').value, 'NIT: —');
  assert.equal(sheet.getCell('A5').value, 'Dirección: —');
});
