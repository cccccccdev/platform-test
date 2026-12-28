import type { OperationRow } from './serviceChannelOperationDemo';

export type AcquirerQuery = { country: string; channel?: string; acquirer?: string };
export type AcquirerGroup = {
  id: string;
  channelAcquirer: string;
  country: string;
  party: string;
  channel: string;
  acquirer: string;
  members: OperationRow[];
  operator?: string;
  operationTime?: string;
};

export function groupPosAcquirers(rows: OperationRow[], query: AcquirerQuery) {
  const groups = new Map<string, AcquirerGroup>();
  const channelFilter = query.channel?.trim().toLowerCase() ?? '';
  const acquirerFilter = query.acquirer?.trim().toLowerCase() ?? '';
  for (const row of rows) {
    if (row.businessType !== 'POS' || !query.country || row.country !== query.country) continue;
    const parts = row.serviceChannel.split('#');
    if (parts.length !== 4 || parts.some(part => !part.trim())) continue;
    const [channel, acquirer] = parts;
    if (!channel.toLowerCase().includes(channelFilter) || !acquirer.toLowerCase().includes(acquirerFilter)) continue;
    const channelAcquirer = `${channel}#${acquirer}`;
    const id = JSON.stringify([row.country, row.party, row.cloud, channelAcquirer]);
    const group = groups.get(id);
    if (!group) {
      groups.set(id, { id, channelAcquirer, country: row.country, party: row.party, channel, acquirer,
        members: [row], operator: row.operator, operationTime: row.operationTime });
      continue;
    }
    group.members.push(row);
    if ((row.operationTime ?? '') > (group.operationTime ?? '')) {
      group.operator = row.operator;
      group.operationTime = row.operationTime;
    }
  }
  return [...groups.values()];
}
