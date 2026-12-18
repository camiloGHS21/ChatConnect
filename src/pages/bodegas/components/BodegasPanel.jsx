import { Table, Badge, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

const BodegasPanel = ({ bodegas, onNueva, onEditar, onMarcarPrincipal }) => (
  <div className="table-responsive">
    <div className="d-flex justify-content-between align-items-center p-3 border-bottom">
      <div>
        <h6 className="fw-bold mb-0">Bodegas de la Empresa</h6>
        <span className="text-muted fs-12">
          La bodega <strong>Principal</strong> se usa por defecto en el inventario.
        </span>
      </div>
      <Button variant="primary" size="sm" onClick={onNueva} className="d-flex align-items-center gap-1">
        <IconifyIcon icon="bx:plus" />
        Nueva Bodega
      </Button>
    </div>
    <Table hover className="table-centered align-middle mb-0">
      <thead className="table-light">
        <tr className="fs-12 text-muted">
          <th>Código</th>
          <th>Nombre</th>
          <th>Descripción</th>
          <th>Estado</th>
          <th className="text-end">Acciones</th>
        </tr>
      </thead>
      <tbody>
        {bodegas.length === 0 ? (
          <tr>
            <td colSpan={5} className="text-center py-4 text-muted fs-13">
              No hay bodegas registradas.
            </td>
          </tr>
        ) : (
          bodegas.map((b) => (
            <tr key={b.id_bodega}>
              <td>
                <span className="badge bg-light text-dark font-monospace">{b.codigo}</span>
              </td>
              <td>
                <span className="fw-semibold text-dark">{b.nombre}</span>
                {b.es_principal && (
                  <Badge bg="primary-subtle" className="text-primary ms-2 fs-11">
                    Principal por defecto
                  </Badge>
                )}
              </td>
              <td className="text-muted fs-12">{b.descripcion || '—'}</td>
              <td>
                <Badge
                  bg={b.estado === 'activo' ? 'success-subtle' : 'secondary-subtle'}
                  className={b.estado === 'activo' ? 'text-success' : 'text-secondary'}
                >
                  {b.estado === 'activo' ? 'Activa' : 'Inactiva'}
                </Badge>
              </td>
              <td className="text-end text-nowrap">
                {!b.es_principal && b.estado === 'activo' && (
                  <Button
                    variant="outline-primary"
                    size="sm"
                    className="me-1"
                    onClick={() => onMarcarPrincipal(b)}
                  >
                    Hacer principal
                  </Button>
                )}
                <Button
                  variant="outline-secondary"
                  size="sm"
                  onClick={() => onEditar(b)}
                  title="Editar bodega"
                >
                  <IconifyIcon icon="bx:edit-alt" />
                </Button>
              </td>
            </tr>
          ))
        )}
      </tbody>
    </Table>
  </div>
);

export default BodegasPanel;
