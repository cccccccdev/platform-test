import type { RoutingScope } from '../basic-info/routingCloudStore';
import type { OperationRow } from './serviceChannelOperationDemo';

function csvCell(value: string | number | undefined) {
  const text = String(value ?? '');
  const safe = /^\s*[=+@-]/.test(text) && typeof value === 'string' ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function serviceChannelCsv(scope: RoutingScope, records: OperationRow[]) {
  const headers = [
    'Country', 'Tenant', 'Env', 'Business Type', 'Service', 'Service Channel', 'Ability', 'Party',
    'Priority', 'Weight', 'Route Status', 'Updatable Status', 'Operator', 'Operation Time',
  ];
  const lines = [headers.map(csvCell).join(',')];
  for (const row of records) {
    const values = [
      scope.country, scope.tenant, scope.environment, row.businessType, row.service, row.serviceChannel, row.ability, row.party,
      row.priority, row.weight, row.routeEnabled ? 'ON' : 'OFF', row.pending ? 'Reviewing' : 'updateable',
      row.operator, row.operationTime,
    ];
    lines.push(values.map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

export function downloadServiceChannels(scope: RoutingScope, records: OperationRow[]) {
  const blob = new Blob([serviceChannelCsv(scope, records)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `Service_Channel_${scope.country}_${scope.tenant}_${scope.environment}_${Date.now()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
