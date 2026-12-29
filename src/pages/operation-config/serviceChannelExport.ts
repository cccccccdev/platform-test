import { currentUser } from '../../mock/currentUser';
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

type ExportFile = {
  id: string;
  fileName: string;
  type: 'Download';
  operator: string;
  operationTime: string;
  readyAt: number;
  csv: string;
};

function fileListKey(scope: RoutingScope) {
  return ['service-channel-exports', currentUser.id, scope.country, scope.tenant, scope.cloud, scope.environment].join(':');
}

export function readServiceChannelFiles(scope: RoutingScope): ExportFile[] {
  return JSON.parse(localStorage.getItem(fileListKey(scope)) ?? '[]');
}

export function queueServiceChannelExport(scope: RoutingScope, records: OperationRow[]) {
  const now = new Date();
  const operationTime = now.toLocaleString('sv-SE');
  const file: ExportFile = {
    id: crypto.randomUUID(),
    fileName: `Service_Channel_${scope.country}_${scope.tenant}_${scope.environment}_${now.getTime()}.csv`,
    type: 'Download',
    operator: currentUser.name,
    operationTime,
    // Simulate task processing while keeping the submitted snapshot across page changes.
    readyAt: now.getTime() + 1500,
    csv: serviceChannelCsv(scope, records),
  };
  const files = [file, ...readServiceChannelFiles(scope)];
  localStorage.setItem(fileListKey(scope), JSON.stringify(files));
}

export function downloadServiceChannels(file: ExportFile) {
  if (Date.now() < file.readyAt) return;
  const blob = new Blob([file.csv], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = file.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
