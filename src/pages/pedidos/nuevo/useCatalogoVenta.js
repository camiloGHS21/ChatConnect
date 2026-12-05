import { useCallback, useEffect, useState } from 'react';
import pedidoService from '@/services/pedidoService';
import clienteService from '@/services/clienteService';
import { armarCategorias, filtrarPorCategoria } from './utils/ventaCalculo';

/** Productos, categorías y clientes reales de la empresa, con los filtros y el tipo de vista. */
export default function useCatalogoVenta() {
  const [datos, setDatos] = useState({ productos: [], categorias: [] });
  const [clientes, setClientes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState({ categoriaId: null, subcategoriaId: null });
  const [vista, setVista] = useState('grid');

  const cargar = useCallback(async () => {
    try {
      setError('');
      const [productos, categorias, listaClientes] = await Promise.all([
        pedidoService.getCatalogoVenta(),
        pedidoService.getCategoriasVenta(),
        clienteService.getClientes(),
      ]);
      setDatos({
        productos: Array.isArray(productos) ? productos : [],
        categorias: Array.isArray(categorias) ? categorias : [],
      });
      setClientes(Array.isArray(listaClientes) ? listaClientes : []);
    } catch (err) {
      console.error('Error al cargar el catálogo de venta:', err);
      setError('No se pudieron cargar los productos y clientes desde el servidor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const categorias = armarCategorias(datos.categorias, datos.productos);
  const categoria = categorias.find((c) => c.id === filtro.categoriaId) || null;
  const subcategoria = categoria?.subcategorias.find((s) => s.id === filtro.subcategoriaId) || null;

  return {
    productos: datos.productos,
    visibles: filtrarPorCategoria(datos.productos, categorias, filtro.categoriaId, filtro.subcategoriaId),
    categorias,
    categoria,
    subcategoria,
    filtro,
    elegirCategoria: (categoriaId) => setFiltro({ categoriaId, subcategoriaId: null }),
    elegirSubcategoria: (subcategoriaId) => setFiltro((f) => ({ ...f, subcategoriaId })),
    clientes,
    setClientes,
    loading,
    error,
    cargar,
    vista,
    setVista,
  };
}
