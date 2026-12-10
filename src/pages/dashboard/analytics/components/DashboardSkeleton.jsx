import { Card, CardBody, Col, Row } from 'react-bootstrap';
import { Skeleton, SkeletonGroup, SkeletonTable } from '@/components/skeleton';

const Encabezado = ({ ancho = 200 }) => (
  <div className="mb-3">
    <Skeleton width={ancho} height={16} className="d-block mb-2" />
    <Skeleton width={ancho + 80} height={10} className="d-block" />
  </div>
);

/** Gráfica de la tarjeta de automatización y flujo de mensajes. */
export const GraficaSkeleton = () => (
  <SkeletonGroup label="Cargando gráficas…">
    <Card className="border-0 shadow-sm">
      <CardBody>
        <Encabezado ancho={220} />
        <div className="d-flex align-items-end gap-3" style={{ height: 240 }}>
          {[55, 85, 40, 100, 65, 75, 50].map((alto, i) => (
            <Skeleton key={i} width="100%" height={`${alto}%`} rounded={6} />
          ))}
        </div>
      </CardBody>
    </Card>
  </SkeletonGroup>
);

const ListaSkeleton = ({ filas = 4 }) => (
  <Card className="border-0 shadow-sm h-100">
    <CardBody>
      <Encabezado ancho={160} />
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="mb-4">
          <div className="d-flex justify-content-between mb-2">
            <Skeleton width="38%" height={12} />
            <Skeleton width="18%" height={12} />
          </div>
          <Skeleton height={6} rounded={3} className="d-block" />
        </div>
      ))}
    </CardBody>
  </Card>
);

/** Reemplaza las secciones de abajo del panel mientras llegan las métricas. */
const DashboardSkeleton = () => (
  <SkeletonGroup label="Cargando el panel de control…">
    <Row>
      <Col xs={12}>
        <Card className="border-0 shadow-sm">
          <CardBody>
            <Encabezado ancho={240} />
            <SkeletonTable
              columnas={['N° Pedido', 'Cliente', 'Entrega', 'Total']}
              celdas={[60, 'avatar', 55, 45]}
              filas={3}
            />
          </CardBody>
        </Card>
      </Col>
    </Row>
    <Row>
      <Col lg={4}>
        <ListaSkeleton filas={3} />
      </Col>
      <Col lg={8}>
        <ListaSkeleton filas={4} />
      </Col>
    </Row>
  </SkeletonGroup>
);

export default DashboardSkeleton;
