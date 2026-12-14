import { useState } from 'react';
import productoService from '@/services/productoService';
import { getProductErrorMessage } from '../productErrorMessage';

/** Crear tipos de inventario y medidas, y cargar los datos predefinidos de la empresa. */
export default function useCatalogoInventario(setCatalogs) {
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const cargarPredefinidos = async () => {
    try {
      setCargando(true);
      setAviso(null);
      await productoService.cargarPredefinidos();
      const data = await productoService.getCatalogos();
      setCatalogs?.((previo) => ({
        ...previo,
        tiposInventario: data.tiposInventario || [],
        medidas: data.medidas || [],
      }));
      setAviso({ variant: 'success', texto: 'Datos predefinidos cargados: tipos de inventario y unidades de medida.' });
    } catch (err) {
      setAviso({ variant: 'danger', texto: getProductErrorMessage(err, 'No se pudieron cargar los datos predefinidos.') });
    } finally {
      setCargando(false);
    }
  };

  const agregar = (lista, creado) =>
    setCatalogs?.((previo) => ({ ...previo, [lista]: [...(previo[lista] || []), creado] }));

  return { cargando, aviso, cerrarAviso: () => setAviso(null), cargarPredefinidos, agregar };
}
