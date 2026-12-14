import test from 'node:test';
import assert from 'node:assert/strict';
import { regenerateVariants } from './variantGenerator.js';

const atributos = [{
  id_atributo: 1, nombre: 'Color', codigo: 'COLOR', genera_variante: true,
  componentes: [{ id_atributo_componente: 7, nombre: 'Rojo', codigo: 'ROJ' }, { id_atributo_componente: 8, nombre: 'Azul', codigo: 'AZU' }],
}];
const asignados = [{ id_atributo: 1, nombre: 'Color', codigo: 'COLOR', componentes_seleccionados: [7, 8] }];

test('Las variantes nuevas no inventan código de barras, existencias ni precio', () => {
  const variantes = regenerateVariants(asignados, atributos, { codigo_interno: 'PRD-7' });

  assert.deepEqual(variantes.map((v) => v.sku), ['PRD-7-ROJ', 'PRD-7-AZU']);
  for (const variante of variantes) {
    assert.equal(variante.codigo_barras, '');
    assert.equal(variante.stock, 0);
    assert.equal(variante.precio, 0);
  }
});

test('El SKU no usa un código de ejemplo mientras el producto no tiene el suyo', () => {
  assert.equal(regenerateVariants(asignados, atributos, {})[0].sku, 'ROJ');
});

test('Al regenerar toma el precio del producto y conserva los datos reales de la variante', () => {
  const [roja, azul] = regenerateVariants(asignados, atributos, {
    codigo_interno: 'PRD-7',
    precio_impuesto: 5000,
    variantes: [{ sku: 'PRD-7-ROJ', codigo_barras: '123', precio: 0, stock: 4 }],
  });

  assert.equal(roja.codigo_barras, '123');
  assert.equal(roja.stock, 4);
  assert.equal(roja.precio, 5000);
  assert.equal(azul.precio, 5000);
});

test('usa el código guardado y no confunde tallas numéricas con identificadores', () => {
  const grupo = { id_atributo: 1, genera_variante: true, componentes: [
    { id_atributo_componente: 39, nombre: '40', codigo: 'CAL40' },
    { id_atributo_componente: 90, nombre: '39', codigo: 'CAL39' },
  ] };
  const asignado = { id_atributo: 1, nombre: 'Talla', componentes_seleccionados: [39] };
  const variantes = regenerateVariants([asignado], [grupo], { codigo_interno: 'Z' });
  assert.deepEqual(variantes.map(v => v.sku), ['Z-CAL40']);
});
