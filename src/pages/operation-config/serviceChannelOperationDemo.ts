import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type OperationEnvironment = 'PROD' | 'PRE' | 'DAILY';
export type OperationalAttributes = {
  transactionAmountMin?: string;
  transactionAmountMax?: string;
  currency?: string;
  dailyAmountLimit?: string;
  dailyCountMin?: string;
  dailyCountMax?: string;
  monthlyAmountLimit?: string;
  monthlyCountMin?: string;
  monthlyCountMax?: string;
  tpx?: string;
  successRate?: string;
  businessSuccessRate?: string;
  cumulativePendingVolume?: string;
  incrementalPendingVolume?: string;
  requestDuration?: string;
  pendingRate?: string;
  settlementCycle?: string;
  reconciliationCycle?: string;
  reconciliationFrequency?: string;
  reconciliationMethod?: string;
  maximumBalance?: string;
  minimumBalance?: string;
};
export type ServiceChannelOperation = {
  serviceChannel: string;
  country: string;
  businessType: string;
  service: string;
  party: string;
  priority?: number;
  weight?: number;
  routeEnabled: boolean;
  operator?: string;
  operationTime?: string;
  attributes?: OperationalAttributes;
  costs?: { id: string; TarrifType: string; Range: string; Rate: string; Flat: string }[];
};
export type OperationFilters = Partial<Pick<ServiceChannelOperation, 'serviceChannel' | 'country' | 'businessType' | 'service'>>;
type OperationChange = { type: 'Config'; priority: number; weight: number } | { type: 'Route Status'; routeEnabled: boolean } | { type: 'Modify'; attributes: OperationalAttributes };
type OperationRow = ServiceChannelOperation & { pending?: OperationChange };

export const defaultOperationFilters = { country: 'NG', businessType: 'BANK_ACCOUNT_CREDIT', service: 'TRANSFER' };

// Temporary response fixture from the supplied production screenshots. The upstream
// synchronization contract will replace this fixture once it has been established.
const nibssAttributes: OperationalAttributes = {
  transactionAmountMin: '1000', transactionAmountMax: '5000000000', currency: 'NG',
  dailyAmountLimit: '100000000000000000', dailyCountMin: '0', dailyCountMax: '10000000',
  monthlyAmountLimit: '100000000000000000', monthlyCountMin: '0', monthlyCountMax: '55000000', tpx: '100000',
  successRate: '90', cumulativePendingVolume: '3500', incrementalPendingVolume: '200', requestDuration: '10000', pendingRate: '3',
  settlementCycle: 'T+1', reconciliationCycle: 'D0', reconciliationFrequency: '12', reconciliationMethod: 'Automated Reconciliation',
  maximumBalance: '100000000000000000', minimumBalance: '75000000000',
};
const snapshot: ServiceChannelOperation[] = [
  { serviceChannel: 'HYDROGEN_NPS', party: 'PALMPAY', routeEnabled: false },
  { serviceChannel: 'PALMPAY_BLOOMS', party: 'BLOOMS', priority: 26, weight: 1, routeEnabled: true, operator: 'Athena', operationTime: '2026-03-23 10:01:32' },
  { serviceChannel: 'PALMPAY_JUPITER', party: 'JUPITER', priority: 1, weight: 1, routeEnabled: true, operator: 'Burny', operationTime: '2025-09-24 10:05:24' },
  { serviceChannel: 'FLEXIBANK', party: 'PALMPAY', priority: 2, weight: 1, routeEnabled: true, operationTime: '2025-09-22 09:32:36' },
  { serviceChannel: 'NIBSS_NPS', attributes: nibssAttributes, costs: [{ id: 'fee', TarrifType: 'Fee', Range: '0 ~ 999999999', Rate: '0', Flat: '403' }], party: 'PALMPAY', priority: 20, weight: 1, routeEnabled: true, operator: 'Athena', operationTime: '2026-12-09 04:15:55' },
  { serviceChannel: 'NIBSS_BLOOMS', party: 'BLOOMS', priority: 26, weight: 1, routeEnabled: true, operator: 'Athena', operationTime: '2026-03-23 10:01:36' },
  { serviceChannel: 'ONELOOP_FX', party: 'PALMPAYHK', priority: 25, weight: 1, routeEnabled: true, operator: 'Kitty', operationTime: '2026-03-18 12:24:53' },
].map((row) => ({ ...defaultOperationFilters, ...row }));

export function operationRowKey(row: ServiceChannelOperation) {
  return JSON.stringify([row.country, row.businessType, row.service, row.serviceChannel, row.party]);
}

export function queryServiceChannelOperations(rows: OperationRow[], filters: OperationFilters) {
  if (!filters.country || !filters.businessType || !filters.service?.trim()) {
    throw new Error('Country, Business Type and Service are required.');
  }
  return rows.filter((row) => row.country === filters.country && row.businessType === filters.businessType
    && row.service === filters.service?.trim()
    && (!filters.serviceChannel || row.serviceChannel.toLowerCase().includes(filters.serviceChannel.trim().toLowerCase())));
}

function roundToTwo(value: number) {
  return Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100) / 100;
}

export const serviceChannelOperationStorageKey = 'route-service-channel-operation-demo';

export const useServiceChannelOperations = create<{
  rowsByEnvironment: Record<OperationEnvironment, OperationRow[]>;
  submit: (environment: OperationEnvironment, key: string, change: OperationChange) => void;
}>()(persist((set, get) => ({
  rowsByEnvironment: { PROD: snapshot, PRE: snapshot, DAILY: snapshot },
  submit: (environment, key, change) => {
    const rows = get().rowsByEnvironment[environment];
    const row = rows.find((item) => operationRowKey(item) === key);
    if (!row) throw new Error('Service Channel was not found.');
    if (row.pending) throw new Error('This configuration is under review.');
    if (change.type === 'Route Status' && change.routeEnabled && (row.priority == null || row.weight == null)) {
      throw new Error('Please configure Priority and Weight first.');
    }
    const update = change.type === 'Config'
      ? { priority: roundToTwo(change.priority), weight: roundToTwo(change.weight) }
      : change.type === 'Modify' ? { attributes: change.attributes } : { routeEnabled: change.routeEnabled };
    const next = environment === 'PROD'
      ? { ...row, pending: change }
      : { ...row, ...update, operationTime: new Date().toISOString().slice(0, 19).replace('T', ' ') };
    set((state) => ({ rowsByEnvironment: { ...state.rowsByEnvironment,
      [environment]: rows.map((item) => operationRowKey(item) === key ? next : item),
    } }));
  },
}), { name: serviceChannelOperationStorageKey }));

// The detail form opens in a new tab. Both tabs must observe the same simulated
// service response, including approval locks and immediately effective changes.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === serviceChannelOperationStorageKey) void useServiceChannelOperations.persist.rehydrate();
  });
}
