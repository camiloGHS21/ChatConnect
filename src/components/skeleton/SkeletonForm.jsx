import { Card, CardBody, Col, Row } from 'react-bootstrap';
import Skeleton from './Skeleton';
import SkeletonGroup from './SkeletonGroup';

/** Formulario de carga: tarjetas con campos (etiqueta + caja) en dos columnas. */
const SkeletonForm = ({ tarjetas = 2, campos = 4, label = 'Cargando formulario…' }) => (
  <SkeletonGroup label={label}>
    {Array.from({ length: tarjetas }, (_, t) => (
      <Card key={t} className="border-0 shadow-sm mb-3">
        <CardBody>
          <Skeleton width={180} height={16} className="d-block mb-1" />
          <Skeleton width={260} height={10} className="d-block mb-4" />
          <Row className="g-3">
            {Array.from({ length: campos }, (_, c) => (
              <Col md={6} key={c}>
                <Skeleton width={110} height={10} className="d-block mb-2" />
                <Skeleton height={38} rounded={6} className="d-block" />
              </Col>
            ))}
          </Row>
        </CardBody>
      </Card>
    ))}
  </SkeletonGroup>
);

export default SkeletonForm;
