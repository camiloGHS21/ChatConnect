import { useState, useEffect, useCallback } from 'react';
import { Card, CardBody, Alert } from 'react-bootstrap';
import PageBreadcrumb from '@/components/layout/PageBreadcrumb';
import PageMetaData from '@/components/PageTitle';
import { SkeletonTable } from '@/components/skeleton';
import bodegaService from '@/services/bodegaService';
import BodegasPanel from './components/BodegasPanel';
import ModalBodega from './components/ModalBodega';

const BodegasPage = () => {
  const [bodegas, setBodegas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [bodegaEditar, setBodegaEditar] = useState(null);

  const cargarBodegas = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await bodegaService.getBodegas();
      setBodegas(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error al cargar bodegas desde PostgreSQL:', err);
      setError('No se pudieron cargar las bodegas desde el servidor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarBodegas();
  }, [cargarBodegas]);

  const marcarPrincipal = async (bodega) => {
    try {
      await bodegaService.actualizarBodega(bodega.id_bodega, { es_principal: true });
      cargarBodegas();
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo cambiar la bodega principal.');
    }
  };

  return (
    <>
      <PageMetaData title="Bodegas - ChatConnect" />
      <PageBreadcrumb title="Gestión de Bodegas" subName="Inventario" />

      {error && (
        <Alert variant="danger" dismissible onClose={() => setError('')} className="py-2 fs-13 mb-3">
          {error}
        </Alert>
      )}

      <Card className="border-0 shadow-sm">
        <CardBody className="p-0">
          {loading ? (
            <SkeletonTable
              label="Cargando bodegas…"
              columnas={['Código', 'Nombre', 'Descripción', 'Estado', 'Acciones']}
              celdas={[30, 55, 65, 'badge', 'acciones']}
            />
          ) : (
            <BodegasPanel
              bodegas={bodegas}
              onNueva={() => { setBodegaEditar(null); setShowModal(true); }}
              onEditar={(b) => { setBodegaEditar(b); setShowModal(true); }}
              onMarcarPrincipal={marcarPrincipal}
            />
          )}
        </CardBody>
      </Card>

      <ModalBodega
        show={showModal}
        onHide={() => setShowModal(false)}
        bodega={bodegaEditar}
        onSaved={cargarBodegas}
      />
    </>
  );
};

export default BodegasPage;
