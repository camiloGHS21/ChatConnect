import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProductRow } from './productoExcelSchema.js';
import { exportProductRelations } from './productoExcelRelations.js';

const catalogs = {};
const parse = values => parseProductRow(values, catalogs, new Set());

test('importa un servicio sin catálogos y sin exigir impuestos', () => {
  assert.deepEqual(parseProductRow({ nombre: 'Asesoría', maneja_inventario: 'NO', categoria_id: '',
    subcategoria_id: '', impuestos_venta_ids: '' }, {}, new Set()), { nombre: 'Asesoría', maneja_inventario: false });
  assert.throws(() => parse({ nombre: 'Servicio', maneja_inventario: 'NO', existencia_inicial: 1 }), /sin inventario/);
});

const extendedCatalogs = { ...catalogs,
  impuestos: [{ id: 3, tipo: 'PORCENTAJE', porcentaje: 19 }, { id: 4, tipo: 'VALOR_FIJO', valor: 10 }],
  proveedores: [{ id: 5 }], listasPrecios: [{ id: 6 }],
};
const parseExtended = values => parseProductRow(values, extendedCatalogs, new Set());

test('asigna impuestos reales de compra y venta y calcula totales', () => {
  const dto = parseExtended({ nombre: 'A', costo_base: 100, precio_base: 200,
    impuestos_compra_ids: '3', impuestos_venta_ids: '3;4' });
  assert.deepEqual(dto.impuestos_compra, [{ impuesto_id: 3, valor_impuesto: 19 }]);
  assert.equal(dto.costo_impuesto, 119);
  assert.equal(dto.precio_impuesto, 248);
  assert.equal(parseExtended({ nombre: 'A', impuestos_venta_ids: '3', precio_impuesto: 300 }).precio_impuesto, 300);
});

test('convierte códigos de barras, proveedores y listas de precios', () => {
  const dto = parseExtended({ nombre: 'A', codigos_barras: '00123;00456', proveedores_ids: '5',
    listas_precios_valores: '6:120,50', descripcion_larga: 'Descripción', ficha_tecnica: 'Ficha' });
  assert.deepEqual(dto.codigos_barras, [{ codigo_barras: '00123', principal: true }, { codigo_barras: '00456', principal: false }]);
  assert.deepEqual(dto.proveedores, [{ proveedor_id: 5, principal: true }]);
  assert.equal(dto.listas_precios[0].precio_venta, 120.5);
  assert.equal(dto.descripcion_larga, 'Descripción');
});

test('exporta relaciones en formato compatible con la importación', () => {
  const original = parseExtended({ nombre: 'A', precio_base: 100, impuestos_venta_ids: '3;4',
    proveedores_ids: '5', codigos_barras: '001;002', listas_precios_valores: '6:120' });
  const exported = exportProductRelations(original);
  const restored = parseExtended({ nombre: 'A', precio_base: 100, ...exported });
  assert.deepEqual(restored, original);
});

test('rechaza impuestos desconocidos, duplicados y listas mal formadas', () => {
  for (const values of [{ impuestos_venta_ids: '999' }, { impuestos_compra_ids: '3;3' },
    { proveedores_ids: '999' }, { listas_precios_valores: '6' }, { listas_precios_valores: '6:-1' },
    { listas_precios_valores: '6:' }, { codigos_barras: '001;001' }]) {
    assert.throws(() => parseExtended({ nombre: 'A', ...values }));
  }
});
