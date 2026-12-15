import { create } from 'zustand';

export type SequentialQueueValue = 'Disabled' | 'Enabled';

export interface SequentialQueueRecord {
  enabled: boolean;
  operator: string;
  operationTime: string;
}

export interface SequentialQueueHistoryEntry {
  version: string;
  value: SequentialQueueValue;
  reason?: string;
  operator: string;
  operationTime: string;
  approvalStatus: string;
}

export const SEQUENTIAL_QUEUE_OPERATOR = 'current.user';

export const sequentialQueueTime = () => new Date().toLocaleString('sv-SE').replace('T', ' ');

/**
 * Configuration is scoped by Country + Channel + Business Type + Ability — i.e. the routed
 * coordinates only. Cloud / Env are deliberately not part of the key: this page configures the
 * business-access behaviour after routing, which is environment agnostic.
 * Country is part of the key because one Channel can serve several countries and the routed
 * configuration is evaluated per routed country.
 */
export const sequentialQueueKey = (
  channel: string,
  businessType: string,
  ability: string,
  country: string,
) => [channel, businessType, ability, country].join(':');

/**
 * Queue status is runtime data that the demo has no backend for. Derive it from the
 * configuration key so the value stays stable across re-renders instead of flickering.
 */
export const mockQueueStatus = (key: string, enabled: boolean) => {
  if (!enabled) return '-';
  const seed = [...key].reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) % 100003, 7);
  const waiting = seed % 9;
  return waiting === 0 ? 'Idle' : `Busy (${waiting} waiting)`;
};

const seedKey = sequentialQueueKey('COBO', 'STABLECOIN', 'ON_RAMP', 'GSA');

const seedRecords: Record<string, SequentialQueueRecord> = {
  [seedKey]: { enabled: true, operator: 'Abe', operationTime: '2026-12-15 10:24:18' },
};

const seedHistory: Record<string, SequentialQueueHistoryEntry[]> = {
  [seedKey]: [
    {
      version: '20261215102418',
      value: 'Enabled',
      reason: 'Channel rejects concurrent calls; trading success rate dropped.',
      operator: 'Abe',
      operationTime: '2026-12-15 10:24:18',
      approvalStatus: '-',
    },
    {
      version: '20261215093002',
      value: 'Disabled',
      operator: 'Abe',
      operationTime: '2026-09-04 10:00:00',
      approvalStatus: '-',
    },
  ],
};

const historyEntry = (
  value: SequentialQueueValue,
  operator: string,
  approvalStatus: string,
  reason?: string,
): SequentialQueueHistoryEntry => ({
  version: String(Date.now()),
  value,
  reason,
  operator,
  operationTime: sequentialQueueTime(),
  approvalStatus,
});

interface BusinessIntegrationState {
  records: Record<string, SequentialQueueRecord>;
  history: Record<string, SequentialQueueHistoryEntry[]>;
  saveRecord: (key: string, value: SequentialQueueValue) => void;
  submitApproval: (key: string, value: SequentialQueueValue, reason: string) => void;
  resetDemoData: () => void;
}

export const useBusinessIntegrationStore = create<BusinessIntegrationState>((set) => ({
  records: seedRecords,
  history: seedHistory,
  saveRecord: (key, value) => set((state) => ({
    records: {
      ...state.records,
      [key]: {
        enabled: value === 'Enabled',
        operator: SEQUENTIAL_QUEUE_OPERATOR,
        operationTime: sequentialQueueTime(),
      },
    },
    history: {
      ...state.history,
      [key]: [historyEntry(value, SEQUENTIAL_QUEUE_OPERATOR, '-'), ...(state.history[key] ?? [])],
    },
  })),
  submitApproval: (key, value, reason) => set((state) => ({
    history: {
      ...state.history,
      [key]: [historyEntry(value, SEQUENTIAL_QUEUE_OPERATOR, 'Pending Approval', reason), ...(state.history[key] ?? [])],
    },
  })),
  resetDemoData: () => set({ records: seedRecords, history: seedHistory }),
}));
