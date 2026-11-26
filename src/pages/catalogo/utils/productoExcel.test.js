import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProductWorkbook, readProductFile } from './productoExcel.js';

const fileFrom = async wb => {
  const buffer = await wb.xlsx.writeBuffer();
  return { name: 'productos.xlsx', size: buffer.byteLength, arrayBuffer: async () => buffer };
};

test('plantilla marca solo nombre obligatorio e incluye impuestos reales', async () => {
  const wb = await buildProductWorkbook({ impuestos: [{ id: 7, nombre: 'IVA', tipo: 'PORCENTAJE', porcentaje: 19 }] });
  const sheet = wb.getWorksheet('Productos');
  const headers = sheet.getRow(1).values.filter(Boolean);
  assert.deepEqual(headers.filter(h => h.includes('(obligatorio)')), ['nombre (obligatorio)']);
  assert.ok(headers.includes('impuestos_venta_ids (opcional)'));
  assert.ok(headers.includes('categoria_id (opcional)'));
  assert.equal(wb.getWorksheet('Impuestos').getCell('A2').value, 7);
  assert.equal(wb.getWorksheet('Impuestos').getCell('E2').value, 19);
  sheet.addRow({ nombre: 'Servicio', maneja_inventario: 'NO' });
  const rows = await readProductFile(await fileFrom(wb));
  assert.equal(rows[0].values.nombre, 'Servicio');
  assert.equal(rows[0].values.maneja_inventario, 'NO');
});

test('exportación conserva impuestos, precios y ceros de códigos de barras', async () => {
  const wb = await buildProductWorkbook({}, [{ nombre: 'A', codigo_interno: '001', precio_base: 100,
    impuestos_venta: [{ impuesto_id: 7 }], codigos_barras: [{ codigo_barras: '000123' }],
    proveedores: [{ proveedor_id: 8 }], listas_precios: [{ lista_precio_id: 9, precio_venta: 150 }] }]);
  const [row] = await readProductFile(await fileFrom(wb));
  assert.equal(row.values.codigo_interno, '001');
  assert.equal(row.values.codigos_barras, '000123');
  assert.equal(row.values.impuestos_venta_ids, '7');
  assert.equal(row.values.listas_precios_valores, '9:150');
});

test('acepta encabezados de plantillas anteriores', async () => {
  const wb = await buildProductWorkbook({});
  const sheet = wb.getWorksheet('Productos');
  sheet.getRow(1).eachCell(cell => { cell.value = String(cell.value).replace(/ \((obligatorio|opcional)\)$/, ''); });
  sheet.addRow({ nombre: 'Anterior' });
  const [row] = await readProductFile(await fileFrom(wb));
  assert.equal(row.values.nombre, 'Anterior');
});
