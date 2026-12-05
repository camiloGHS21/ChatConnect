import test from 'node:test';
import assert from 'node:assert/strict';
import { generarMetadatos } from './generarMetadatos.js';

const catalogos = {
  categorias: [{ id: 1, nombre: 'Herramientas' }],
  subcategorias: [{ id: 2, nombre: 'Manuales' }],
  marcas: [{ id: 3, nombre: 'Acme' }],
};

test('Arma los metadatos solo con datos del producto', () => {
  const metadatos = generarMetadatos(
    { nombre: 'Martillo de Uña', descripcion_corta: 'Mango de madera', categoria_id: 1, subcategoria_id: 2, marca_id: 3, etiquetas: ['Oferta'] },
    catalogos,
  );

  assert.deepEqual(metadatos, {
    titulo_seo: 'Martillo de Uña | Acme',
    slug: '/productos/martillo-de-una',
    descripcion_seo: 'Mango de madera',
    palabras_clave: 'martillo de uña, herramientas, manuales, acme',
    etiquetas: ['Oferta', 'Herramientas', 'Manuales', 'Acme'],
  });
});

test('Sin categoría ni marca no rellena con textos genéricos', () => {
  const metadatos = generarMetadatos({ nombre: 'Martillo' });

  assert.equal(metadatos.titulo_seo, 'Martillo');
  assert.equal(metadatos.descripcion_seo, 'Martillo');
  assert.equal(metadatos.palabras_clave, 'martillo');
  assert.deepEqual(metadatos.etiquetas, []);
});

test('Sin nombre no genera nada', () => {
  assert.equal(generarMetadatos({ nombre: '  ' }), null);
});
