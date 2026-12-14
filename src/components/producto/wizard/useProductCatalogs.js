import { useState, useEffect, useRef, useMemo } from 'react';
import productoService from '@/services/productoService';
import { buildInitialAttributes } from '../attributes/attributeHelpers';

/**
 * Hook para cargar y estructurar los catálogos maestros desde PostgreSQL.
 */
export const useProductCatalogs = (updateField, { productId, borradorId } = {}) => {
  const esNuevo = !productId;
  const origen = useMemo(() => productId ? { producto_id: productId } : { borrador_id: borradorId }, [productId, borradorId]);
  const [catalogs, setCatalogs] = useState({});
  const [loading, setLoading] = useState(true);
  const updateFieldRef = useRef(updateField);

  // El callback del formulario cambia por render; no debe reiniciar la carga.
  useEffect(() => {
    updateFieldRef.current = updateField;
  }, [updateField]);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setCatalogs({});
    const loadData = async () => {
      try {
        const [catData, code] = await Promise.all([
          productoService.getCatalogos(undefined, origen),
          esNuevo ? productoService.getSiguienteCodigo().catch(() => '') : '',
        ]);
        if (!isMounted) return;

        const categoriesWithSubs = (catData.categorias || []).map(cat => ({
          ...cat,
          subcategorias: (catData.subcategorias || []).filter(sub => String(sub.categoria_id) === String(cat.id)),
        }));

        const { atributos, atributosComponentes, ...otrosCatalogos } = catData;

        setCatalogs({
          ...otrosCatalogos,
          categorias: categoriesWithSubs,
          atributos: buildInitialAttributes(atributos, atributosComponentes),
        });

        if (code) {
          updateFieldRef.current?.('codigo_interno', code);
        }

        // Al editar, el código y la unidad de medida son los del producto cargado.
        const medida94 = esNuevo && (catData.medidas || []).find(m => String(m.codigo) === '94');
        if (medida94) {
          updateFieldRef.current?.('medida_id', String(medida94.id));
        }
      } catch (err) {
        if (isMounted) setCatalogs(prev => ({ ...prev, atributos: null }));
        console.warn('Error al cargar catálogos desde backend:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadData();
    return () => { isMounted = false; };
  }, [esNuevo, origen]);

  return { catalogs: { ...catalogs, origen }, setCatalogs, loading };
};

export default useProductCatalogs;
