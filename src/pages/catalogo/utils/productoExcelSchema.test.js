import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProductRow } from './productoExcelSchema.js';

const catalogs = { categorias: [{ id: 1 }], subcategorias: [{ id: 2, categoria_id: 1 }], marcas: [] };
const parse = values => parseProductRow(values, catalogs, new Set(['existente']));

test('permite código automático y convierte números y booleanos', () => {
  assert.deepEqual(parse({ nombre: ' Producto ', costo_base: '12,50', maneja_inventario: 'NO' }),
    { nombre: 'Producto', costo_base: 12.5, maneja_inventario: false });
});
test('rechaza códigos existentes sin distinguir mayúsculas', () => {
  assert.throws(() => parse({ nombre: 'Producto', codigo_interno: 'EXISTENTE' }), /Código existente/);
});
test('valida nombre, importes y booleanos', () => {
  for (const row of [{}, { nombre: 'A', precio_base: -1 }, { nombre: 'A', precio_base: 'abc' },
    { nombre: 'A', maneja_inventario: 'quizá' }, { nombre: 'A', stock_minimo: 1.5 }]) {
    assert.throws(() => parse(row));
  }
});
test('valida pertenencia a catálogos y relación categoría/subcategoría', () => {
  assert.throws(() => parse({ nombre: 'A', marca_id: 99 }), /ID no encontrado/);
  assert.throws(() => parse({ nombre: 'A', subcategoria_id: 2 }), /no pertenece/);
  assert.equal(parse({ nombre: 'A', categoria_id: 1, subcategoria_id: 2 }).subcategoria_id, 2);
});
test('valida estados y límites de inventario', () => {
  assert.throws(() => parse({ nombre: 'A', estado_publicacion: 'borrador' }), /no_publicado/);
  assert.throws(() => parse({ nombre: 'A', stock_minimo: 10, stock_maximo: 5 }), /stock_maximo/);
  assert.equal(parse({ nombre: 'A', estado_publicacion: 'no_publicado' }).estado_publicacion, 'no_publicado');
});
