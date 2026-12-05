/**
 * Búsqueda y totales de la pantalla «Nuevo pedido». Los totales son una vista previa:
 * el backend los vuelve a calcular con los precios de PostgreSQL al guardar.
 */
export const ALCANCES = [
  { id: 'todo', label: 'Todo', campos: ['nombre', 'codigo_barras', 'referencia', 'sku'] },
  { id: 'nombre', label: 'Nombre', campos: ['nombre'] },
  { id: 'codigo', label: 'Código de barras', campos: ['codigo_barras'] },
  { id: 'referencia', label: 'Referencia', campos: ['referencia', 'sku'] },
];

export const STOCK_BAJO = 10;

export const normalizar = (texto) =>
  String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Un código exacto (lector de barras) gana a las coincidencias parciales. */
export function buscarProductos(productos, texto, alcance = 'todo') {
  const termino = normalizar(texto);
  if (!termino) return productos;
  const { campos } = ALCANCES.find((a) => a.id === alcance) || ALCANCES[0];
  const codigos = campos.filter((c) => c !== 'nombre');
  const fuentes = (p) => [p, ...(p.variantes || [])];
  const exactos = productos.filter((p) => fuentes(p).some((f) => codigos.some((c) => normalizar(f[c]) === termino)));
  if (exactos.length) return exactos;
  const palabras = termino.split(/\s+/);
  return productos.filter((p) => {
    const contenido = fuentes(p).flatMap((f) => campos.map((c) => normalizar(f[c]))).join(' ');
    return palabras.every((palabra) => contenido.includes(palabra));
  });
}

export const estaAgotado = (p) => Boolean(p.maneja_inventario) && p.disponible <= 0;

/** Todas las categorías de la empresa con sus subcategorías y cuántos productos tiene cada una. */
export function armarCategorias(categorias, productos) {
  const contar = (campo, id) => productos.filter((p) => p[campo] === id).length;
  const arbol = categorias.map((c) => ({
    ...c,
    total: contar('categoria_id', c.id),
    subcategorias: (c.subcategorias || []).map((s) => ({ ...s, total: contar('subcategoria_id', s.id) })),
  }));
  const sueltos = productos.filter((p) => !arbol.some((c) => c.id === p.categoria_id)).length;
  if (sueltos) arbol.push({ id: 0, nombre: 'Sin categoría', total: sueltos, subcategorias: [] });
  return arbol.sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
}

export function filtrarPorCategoria(productos, categorias, categoriaId, subcategoriaId) {
  if (categoriaId === null) return productos;
  return productos.filter((p) => {
    if (categoriaId === 0) return !categorias.some((c) => c.id !== 0 && c.id === p.categoria_id);
    return p.categoria_id === categoriaId && (subcategoriaId === null || p.subcategoria_id === subcategoriaId);
  });
}

const redondear = (n) => Math.round(n * 100) / 100;

export function calcularTotales(lineas, porcentajeDescuento = 0) {
  let subtotal = 0;
  let descuento = 0;
  let impuesto = 0;
  const tasas = new Set();
  let hayValorFijo = false;
  for (const { producto, cantidad, precio = producto.precio } of lineas) {
    const bruto = redondear(precio * cantidad);
    const rebaja = redondear((bruto * porcentajeDescuento) / 100);
    const base = redondear(bruto - rebaja);
    subtotal += bruto;
    descuento += rebaja;
    let porcentajeLinea = 0;
    for (const i of producto.impuestos || []) {
      impuesto += redondear((base * i.porcentaje) / 100 + i.valor_fijo * cantidad);
      porcentajeLinea += i.porcentaje;
      if (i.valor_fijo) hayValorFijo = true;
    }
    tasas.add(porcentajeLinea);
  }
  const [tasa] = tasas;
  return {
    subtotal: redondear(subtotal),
    descuento: redondear(descuento),
    impuesto: redondear(impuesto),
    total: redondear(subtotal - descuento + impuesto),
    etiquetaImpuesto: tasas.size === 1 && tasa > 0 && !hayValorFijo ? `Impuestos (${tasa}%)` : 'Impuestos',
  };
}
