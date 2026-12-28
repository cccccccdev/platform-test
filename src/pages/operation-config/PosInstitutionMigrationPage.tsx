import RoutingHeading from './RoutingHeading';
import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';

export default function PosInstitutionMigrationPage() {
  const navigate = useNavigate();
  return <div className="operation-config-page">
    <div className="availability-monitoring-heading">
      <RoutingHeading>POS Service Channel Institution</RoutingHeading>
    </div>
    <Result
      status="info"
      title="POS Service Channel Institution has moved"
      subTitle="Open Service Channel Institution, select POS as the Business Type, then choose a Service and click Query."
      extra={<Button type="primary" onClick={() => navigate('/operation-config/service-channel-institution')}>
        Go to Service Channel Institution
      </Button>}
    />
  </div>;
}
