import { create } from 'zustand';
import { mockChannels } from '../../mock/data';
import { initialServiceRecords } from '../basic-info/serviceReferenceData';
import { coboAssetRouteScope, coboPayoutAssetRoutes } from '../channel-integration/coboAssetRouteFixture';

export type AssetRouteScope = { cloud: string; environment: string };
export type AssetRouteFilters = {
  serviceChannel?: string; businessType?: string; service?: string; party?: string; country?: string; status?: string;
  sourceCurrency?: string; sourceChain?: string; targetCurrency?: string; targetChain?: string; institutionCode?: string;
};
export const defaultAssetRouteFilters = { businessType: 'STABLECOIN', service: 'PAY_OUT', party: 'ONELOOP', country: 'GSA' };
type AssetRouteRow = typeof coboPayoutAssetRoutes[number] & AssetRouteScope & {
  serviceChannel: string; service: string; party: string; enabled: boolean; pendingStatus?: boolean;
};

// Simulate the developer's existing manual import from the Channel Info scope.
// The imported copy remains independently maintained by the routing system.
const channel = mockChannels.find((item) => item.code === coboAssetRouteScope.channel)!;
const mappedServices = initialServiceRecords[coboAssetRouteScope.businessType]
  .filter((service) => service.capabilityReferences?.some((ref) => ref.ability === coboAssetRouteScope.ability));
const manuallyImportedRows: AssetRouteRow[] = coboPayoutAssetRoutes.flatMap((route) => mappedServices.map((service) => ({
  ...route, cloud: coboAssetRouteScope.cloud, environment: coboAssetRouteScope.environment,
  serviceChannel: channel.code, party: channel.party[0], service: service.name, enabled: true,
})));

export function assetRouteKey(row: AssetRouteRow) {
  return `${row.cloud}:${row.environment}:${row.serviceChannel}:${row.party}:${row.service}:${row.id}`;
}

export function queryAssetRoutes(rows: AssetRouteRow[], scope: AssetRouteScope, filters: AssetRouteFilters) {
  return rows.filter((row) => row.cloud === scope.cloud && row.environment === scope.environment
    && (Object.entries(filters) as [keyof AssetRouteFilters, string][]).every(([field, value]) => {
      if (!value) return true;
      if (field === 'status') return row.enabled === (value === 'ON');
      return String(row[field] ?? '').toLowerCase().includes(value.trim().toLowerCase());
    }));
}

export const useServiceChannelAssetRoutes = create<{
  rows: AssetRouteRow[];
  updateStatus: (key: string, enabled: boolean) => void;
}>((set, get) => ({
  rows: manuallyImportedRows,
  updateStatus: (key, enabled) => {
    const row = get().rows.find((item) => assetRouteKey(item) === key);
    if (!row) throw new Error('Asset Route not found.');
    if (row.pendingStatus !== undefined) throw new Error('This configuration is under review.');
    set(({ rows }) => ({ rows: rows.map((item) => assetRouteKey(item) === key
      ? item.environment === 'PROD' ? { ...item, pendingStatus: enabled }
        : { ...item, enabled, operator: 'Current User', operationTime: new Date().toISOString().slice(0, 19).replace('T', ' ') }
      : item) }));
  },
}));
