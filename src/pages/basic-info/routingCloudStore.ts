import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type RoutingCloudMapping = { country: string; tenant: string; cloud: string };
export type RoutingEnvironment = 'DAILY' | 'UAT' | 'PROD';
export type RoutingScope = RoutingCloudMapping & { environment: RoutingEnvironment };
export const demoPartyTenants: Record<string, string> = { PALMPAY: 'PALMPAY', 'PalmPay NG': 'PALMPAY', 'PalmPay GH': 'PALMPAY', FLEXI: 'PALMPAY', BLOOMS: 'BLOOMS', JUPITER: 'JUPITER', PALMPAYHK: 'PALMPAYHK', ONELOOP: 'ONELOOP' };
export const tenantForParty = (party: string) => demoPartyTenants[party] ?? party;
export const useRoutingCloudStore = create<{ mappings: RoutingCloudMapping[]; save: (record: RoutingCloudMapping) => void }>()(persist((set) => ({
  mappings: [
    { country: 'NG', tenant: 'PALMPAY', cloud: 'ALIYUN' }, { country: 'NG', tenant: 'BLOOMS', cloud: 'MFB' },
    { country: 'NG', tenant: 'JUPITER', cloud: 'JUPITER' }, { country: 'NG', tenant: 'PALMPAYHK', cloud: 'ALIYUN' },
    { country: 'GSA', tenant: 'ONELOOP', cloud: 'ONELOOP_INFRA' }, { country: 'BD', tenant: 'PALMPAY', cloud: 'BD' },
  ],
  save: (record) => set(({ mappings }) => ({ mappings: [...mappings.filter((item) => item.country !== record.country || item.tenant !== record.tenant), record] })),
}), { name: 'route-cloud-mapping-v1' }));
