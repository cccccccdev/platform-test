const labels = {
  businessType: 'Business Type', service: 'Service', country: 'Country', tenant: 'Tenant', environment: 'Env',
};

type QueryContext = Partial<Record<keyof typeof labels, string>>;

export default function RoutingQueryContext({ query }: { query?: QueryContext }) {
  const entries = Object.entries(query ?? {}).filter(([, value]) => value?.trim());
  if (!entries.length) return null;
  return <div className="routing-query-context">
    {entries.map(([key, value]) => <span className="flow-groups-channel" key={key}>{labels[key as keyof typeof labels]}: {value}</span>)}
  </div>;
}
