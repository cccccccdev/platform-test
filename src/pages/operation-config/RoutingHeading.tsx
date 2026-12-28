import { Tag } from 'antd';
import type { ReactNode } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { RoutingScope } from '../basic-info/routingCloudStore';

export default function RoutingHeading({ children }: { children: ReactNode }) {
  const { country, tenant, environment } = useOutletContext<RoutingScope>();
  return <div className="routing-page-heading-row">
    <h1>{children}</h1>
    <Tag color="green">{country} - {tenant} - {environment}</Tag>
  </div>;
}
