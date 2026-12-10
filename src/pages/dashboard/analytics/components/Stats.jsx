import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { KpiValue } from '@/components/skeleton';
import { Card, CardBody, Col, Row } from 'react-bootstrap';

const StatCard = ({ amount, icon, variant, name, loading }) => {
  return (
    <Card>
      <CardBody className="kpi-body d-flex align-items-center justify-content-between gap-2">
        <div className={`avatar-md bg-opacity-10 rounded flex-centered bg-${variant}`}>
          <IconifyIcon icon={icon} height={32} width={32} className={`text-${variant} `} />
        </div>
        <div className="text-end">
          <p className="text-muted mb-0 text-truncate">{name}</p>
          <h3 className="text-dark mt-1 mb-0"><KpiValue loading={loading}>{amount}</KpiValue></h3>
        </div>
      </CardBody>
    </Card>
  );
};

/**
 * Tarjetas KPI del panel. Recibe los valores ya calculados desde `useDashboard`
 * (datos reales de PostgreSQL, sin mocks estáticos).
 */
const Stats = ({ items = [], loading = false }) => {
  return (
    <Row className="g-3 g-md-4 mb-3">
      {items.map((stat) => (
        <Col xs={6} xxl={12} key={stat.name}>
          <StatCard {...stat} loading={loading} />
        </Col>
      ))}
    </Row>
  );
};

export default Stats;
