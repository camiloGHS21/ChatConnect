import { Row, Col, Card, CardBody } from 'react-bootstrap';
import { KpiValue } from '@/components/skeleton';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

const TARJETAS = [
  { clave: 'totalPendientes', titulo: 'Total Pendientes', icono: 'iconamoon:clock-duotone', color: 'secondary' },
  { clave: 'totalPreparacion', titulo: 'Total Preparación', icono: 'iconamoon:shopping-bag-duotone', color: 'info' },
  { clave: 'totalDespachados', titulo: 'Total Despachados', icono: 'iconamoon:box-duotone', color: 'primary' },
  { clave: 'totalEntregados', titulo: 'Total Entregados', icono: 'iconamoon:check-circle-1-duotone', color: 'success' },
];

const PedidosKpiCards = (totales) => (
  <Row className="g-3 mb-3">
    {TARJETAS.map(({ clave, titulo, icono, color }) => (
      <Col xs={6} lg={3} key={clave}>
        <Card className="border-0 shadow-sm" data-testid={`pedidos-kpi-${clave}`}>
          <CardBody className="kpi-body d-flex align-items-center gap-3">
            <div className={`avatar-md rounded bg-${color}-subtle text-${color} flex-centered`}>
              <IconifyIcon icon={icono} className="fs-24" />
            </div>
            <div>
              <h4 className={`fw-bold mb-0 text-${color}`}><KpiValue loading={totales.loading}>{totales[clave] ?? 0}</KpiValue></h4>
              <span className="text-muted fs-12">{titulo}</span>
            </div>
          </CardBody>
        </Card>
      </Col>
    ))}
  </Row>
);

export default PedidosKpiCards;
