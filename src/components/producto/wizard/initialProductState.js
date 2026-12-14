/**
 * Estado de un producto nuevo: vacío, sin datos de ejemplo. Los únicos valores puestos son los
 * neutros que el asistente necesita; el código interno lo asigna PostgreSQL.
 */
export const getInitialProductState = (siguienteCodigo = '') => ({
  // SECCIÓN 1 — Información general
  codigo_interno: siguienteCodigo || '',
  nombre: '',
  referencia: '',
  categoria: '',
  categoria_id: '',
  subcategoria: '',
  subcategoria_id: '',
  marca: '',
  marca_id: '',
  descripcion_corta: '',
  descripcion_larga: '',
  ficha_tecnica: '',
  estado_producto: 'activo',
  estado_publicacion: 'publicado',

  // SECCIÓN 2 — Costos y precios
  costo_base: 0,
  impuestos_compra: [],
  costo_impuesto: 0,
  precio_base: 0,
  impuestos_venta: [],
  precio_impuesto: 0,
  utilidad_valor: 0,
  ganancia_final: 0,
  utilidad_bruta: 0,
  utilidad_porcentaje: 0,

  // SECCIÓN 3 — Listas de precios (solo registros reales seleccionados/creados)
  listas_precios: [],

  // SECCIÓN 4 — Asignación de retenciones del catálogo al producto
  retenciones: [],

  // SECCIÓN 5 — Inventario
  maneja_inventario: true,
  tipo_inventario_id: '',
  medida_id: '',
  presentacion: '',
  stock_minimo: 0,
  stock_maximo: 0,
  existencia_inicial: 0,

  // SECCIÓN 6 — Referencias y códigos
  referencias: [],
  codigos_barras: [],
  proveedores: [],

  // SECCIÓN 7 & 8 — Atributos y Variantes
  borrador_id: crypto.randomUUID(),
  atributos_asignados: [],
  variantes: [],

  // Metadatos para la IA y buscadores (producto_seo_ia)
  titulo_seo: '',
  slug: '',
  descripcion_seo: '',
  palabras_clave: '',
  etiquetas: [],
  sinonimos: '',
  texto_busqueda: '',
  caracteristicas: '',
  usos: '',
  publico_objetivo: '',
  indexable: true,
  contenido_ia: '',

  // Imágenes (producto_imagen)
  imagenes: [],
});

export default getInitialProductState;
