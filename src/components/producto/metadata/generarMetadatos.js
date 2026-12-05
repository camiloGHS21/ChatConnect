const nombreEnCatalogo = (lista, id) => lista?.find((item) => String(item.id) === String(id))?.nombre || '';

const sinRepetir = (valores) => [...new Set(valores.filter(Boolean))];

const aSlug = (texto) =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Arma los metadatos de búsqueda solo con lo que ya tiene el producto: nombre, descripción corta,
 * categoría, subcategoría y marca. Devuelve null si todavía no hay nombre.
 */
export const generarMetadatos = (datos, catalogos = {}) => {
  const nombre = (datos?.nombre || '').trim();
  if (!nombre) return null;

  const clasificacion = [
    nombreEnCatalogo(catalogos.categorias, datos.categoria_id) || datos.categoria,
    nombreEnCatalogo(catalogos.subcategorias, datos.subcategoria_id) || datos.subcategoria,
  ];
  const marca = nombreEnCatalogo(catalogos.marcas, datos.marca_id) || datos.marca;

  return {
    titulo_seo: sinRepetir([nombre, marca]).join(' | ').slice(0, 250),
    slug: `/productos/${aSlug(nombre)}`,
    descripcion_seo: (datos.descripcion_corta || '').trim() || nombre,
    palabras_clave: sinRepetir([nombre, ...clasificacion, marca].map((v) => v?.toLowerCase())).join(', '),
    etiquetas: sinRepetir([...(datos.etiquetas || []), ...clasificacion, marca]),
  };
};

export default generarMetadatos;
