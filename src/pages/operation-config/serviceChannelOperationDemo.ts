import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type OperationEnvironment = 'PROD' | 'PRE' | 'UAT' | 'DAILY';
export type AvailablePeriod = { fromDay: string; toDay: string; fromTime: string; toTime: string };
export type OperationalAttributes = {
  availablePeriods?: AvailablePeriod[];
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
  ability?: string;
  cloud?: string;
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
export type OperationRow = ServiceChannelOperation & { pending?: OperationChange };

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

const demoOperationalRows: ServiceChannelOperation[] = [
  { serviceChannel:'DEMO_TRANSFER_PRIMARY', party:'PALMPAY',country:'NG',businessType:'BANK_ACCOUNT_CREDIT',service:'TRANSFER',ability:'TRANSFER_INTER',cloud:'ALIYUN',priority:10,weight:1,routeEnabled:true,attributes:nibssAttributes,operator:'Demo',operationTime:'2026-12-23 10:00:00' },
  { serviceChannel:'DEMO_PAYOUT_PRIMARY',party:'ONELOOP',country:'GSA',businessType:'STABLECOIN',service:'PAY_OUT',ability:'PAY_OUT',cloud:'ONELOOP_INFRA',priority:10,weight:1,routeEnabled:true,operator:'Demo',operationTime:'2026-12-23 10:00:00' },
  { serviceChannel:'RoutingDemo#STANBIC#FIDESIC#Switch_Auto',party:'PALMPAY',country:'NG',businessType:'POS',service:'PURCHASE',ability:'PURCHASE',cloud:'ALIYUN',priority:10,weight:1,routeEnabled:true,operator:'Demo',operationTime:'2026-12-23 10:00:00' },
];

const posSample: OperationalAttributes = {
  settlementCycle: 'T1', reconciliationCycle: 'D1', reconciliationFrequency: '1',
  reconciliationMethod: 'Manual Reconciliation', maximumBalance: '100000000000000000', minimumBalance: '0',
  transactionAmountMin: '1000', transactionAmountMax: '999900', currency: 'NG',
  dailyAmountLimit: '1000000000000000', dailyCountMin: '0', dailyCountMax: '10000000',
  monthlyAmountLimit: '1000000000000000', monthlyCountMin: '0', monthlyCountMax: '10000000', tpx: '3000',
  availablePeriods: [{ fromDay: 'Monday', toDay: 'Sunday', fromTime: '00:00:00', toTime: '23:59:59' }],
};

export function attributesFor(row: ServiceChannelOperation) {
  return row.attributes ?? (row.businessType === 'POS' ? posSample : undefined);
}

export function operationRowKey(row: ServiceChannelOperation) {
  return JSON.stringify([row.country, row.businessType, row.service, row.serviceChannel, row.party, row.ability, row.cloud]);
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
  addServiceChannelRows: (rows: Array<ServiceChannelOperation & { environment: OperationEnvironment }>) => void;
  submit: (environment: OperationEnvironment, key: string | string[], change: OperationChange) => void;
}>()(persist((set, get) => ({
  rowsByEnvironment: { PROD: [...snapshot,...demoOperationalRows], PRE: snapshot, UAT: snapshot, DAILY: [...snapshot,...demoOperationalRows] },
  addServiceChannelRows: rows => {
    const current = get().rowsByEnvironment;
    let next = current;
    for (const { environment, ...row } of rows) {
      const existing = next[environment] ?? [];
      if (existing.some(item => operationRowKey(item) === operationRowKey(row))) continue;
      next = { ...next, [environment]: [...existing, row] };
    }
    // The persist middleware writes even when a setter returns the original state.
    if (next !== current) set({ rowsByEnvironment: next });
  },
  submit: (environment, key, change) => {
    const rows = get().rowsByEnvironment[environment] ?? [];
    const keys = new Set(Array.isArray(key) ? key : [key]);
    if (keys.size > 1 && change.type !== 'Modify') throw new Error('Only operational attributes can be changed as a group.');
    const members = rows.filter(item => keys.has(operationRowKey(item)));
    if (!members.length || members.length !== keys.size) throw new Error('Service Channel was not found.');
    if (members.some(item => item.pending)) throw new Error('This configuration is under review.');
    const row = members[0];
    if (change.type === 'Route Status' && change.routeEnabled && (row.priority == null || row.weight == null)) {
      throw new Error('Please configure Priority and Weight first.');
    }
    const operationTime = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const updated = rows.map(item => {
      if (!keys.has(operationRowKey(item))) return item;
      // The acquirer form owns only two sections. Keep each member's other attributes.
      const next = change.type === 'Modify'
        ? { ...change, attributes: { ...item.attributes, ...change.attributes } }
        : change;
      if (environment === 'PROD') return { ...item, pending: next };
      const update = next.type === 'Config'
        ? { priority: roundToTwo(next.priority), weight: roundToTwo(next.weight) }
        : next.type === 'Modify' ? { attributes: next.attributes } : { routeEnabled: next.routeEnabled };
      return { ...item, ...update, operationTime };
    });
    set({ rowsByEnvironment: { ...get().rowsByEnvironment, [environment]: updated } });
  },
}), { name: serviceChannelOperationStorageKey, version:1, migrate:persisted=>{const old=persisted as {rowsByEnvironment?:Record<OperationEnvironment,OperationRow[]>}; const rows=old.rowsByEnvironment??{PROD:snapshot,PRE:snapshot,UAT:snapshot,DAILY:snapshot}; return {...old,rowsByEnvironment:{...rows,PROD:[...(rows.PROD??[]),...demoOperationalRows.filter(row=>!rows.PROD?.some(r=>operationRowKey(r)===operationRowKey(row)))],DAILY:[...(rows.DAILY??[]),...demoOperationalRows.filter(row=>!rows.DAILY?.some(r=>operationRowKey(r)===operationRowKey(row)))]}};} }));

// The detail form opens in a new tab. Both tabs must observe the same simulated
// service response, including approval locks and immediately effective changes.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === serviceChannelOperationStorageKey) void useServiceChannelOperations.persist.rehydrate();
  });
}
