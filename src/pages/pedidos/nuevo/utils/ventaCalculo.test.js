import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { armarCategorias, buscarProductos, calcularTotales, estaAgotado, filtrarPorCategoria } from './ventaCalculo.js';
import { alternarOpcion, describirOpciones, faltantes, opcionDisponible, varianteDeCodigo, varianteElegida } from './opciones.js';

const iva = [{ id: 1, nombre: 'IVA', porcentaje: 19, valor_fijo: 0 }];
const productos = [
  { id: 1, nombre: 'Café Americano', referencia: 'CAF-001', sku: 'P1', codigo_barras: '770123', categoria: 'Café', categoria_id: 1, subcategoria_id: 10, precio: 6500, impuestos: iva },
  { id: 2, nombre: 'Croissant', referencia: 'PAN-014', sku: 'P2', codigo_barras: '7701234', categoria: 'Panadería', categoria_id: 2, subcategoria_id: null, precio: 5200, impuestos: iva },
];

describe('ventaCalculo', () => {
  it('busca sin distinguir tildes y respeta el alcance', () => {
    assert.deepEqual(buscarProductos(productos, 'cafe amer').map((p) => p.id), [1]);
    assert.deepEqual(buscarProductos(productos, 'croissant', 'referencia'), []);
  });

  it('un código de barras exacto descarta las coincidencias parciales', () => {
    assert.deepEqual(buscarProductos(productos, '770123').map((p) => p.id), [1]);
  });

  it('calcula subtotal, descuento, impuesto sobre la base rebajada y total', () => {
    const t = calcularTotales([{ producto: productos[0], cantidad: 2 }, { producto: productos[1], cantidad: 1 }], 5);
    assert.deepEqual(t, { subtotal: 18200, descuento: 910, impuesto: 3285.1, total: 20575.1, etiquetaImpuesto: 'Impuestos (19%)' });
  });

  it('solo marca agotado lo que maneja inventario', () => {
    assert.equal(estaAgotado({ maneja_inventario: false, disponible: 0 }), false);
    assert.equal(estaAgotado({ maneja_inventario: true, disponible: 0 }), true);
  });

  it('conserva las categorías vacías y filtra por subcategoría', () => {
    const arbol = armarCategorias(
      [{ id: 1, nombre: 'Café', subcategorias: [{ id: 10, nombre: 'Caliente' }] }, { id: 3, nombre: 'Aseo', subcategorias: [] }],
      productos,
    );
    assert.deepEqual(arbol.map((c) => [c.nombre, c.total]), [['Café', 1], ['Sin categoría', 1], ['Aseo', 0]]);
    assert.deepEqual(filtrarPorCategoria(productos, arbol, 1, 10).map((p) => p.id), [1]);
    assert.deepEqual(filtrarPorCategoria(productos, arbol, 0, null).map((p) => p.id), [2]);
  });
});

describe('opciones de producto', () => {
  const voltaje = { id: 1, nombre: 'Voltaje', obligatorio: true, multiple: false, componentes: [{ id: 11, nombre: '110V' }, { id: 12, nombre: '220V' }] };
  const presentacion = { id: 2, nombre: 'Presentación', obligatorio: true, multiple: false, componentes: [{ id: 21, nombre: 'Solo' }, { id: 22, nombre: 'Kit' }] };
  const taladro = {
    id: 1, maneja_inventario: true, disponible: 5, stock_por_variante: true, atributos: [voltaje, presentacion],
    variantes: [
      { id: 100, sku: 'T-110-S', componentes: [11, 21], disponible: 5 },
      { id: 101, sku: 'T-220-K', componentes: [12, 22], disponible: 0 },
    ],
  };

  it('resuelve la variante, bloquea combinaciones sin stock y suelta las incompatibles', () => {
    assert.equal(varianteElegida(taladro, [11, 21]).id, 100);
    assert.equal(opcionDisponible(taladro, [], voltaje, 12), false);
    assert.deepEqual(alternarOpcion(taladro, [11, 21], presentacion, 22), [22]);
    assert.deepEqual(faltantes(taladro, [11], null), ['Presentación']);
  });

  it('reconoce el código de una variante y la describe', () => {
    const variante = varianteDeCodigo(taladro, 't-110-s');
    assert.equal(variante.id, 100);
    assert.equal(describirOpciones(taladro, variante), '110V · Solo');
  });
});
