import { routingDemoProfileScopes } from '../../mock/data';
import { getCreatedIntegrationRecord } from './channelCreationStore';

export type ChannelBusinessTypeScope = {
  bt: string;
  mode: 'CONFIG' | 'CODE';
  countries: string[];
  operator: string;
  operationTime: string;
};
const storageKey = 'platform-test-channel-business-type-scopes';

export function getChannelBusinessTypeScopes(channelCode: string): ChannelBusinessTypeScope[] {
  const saved = typeof sessionStorage === 'undefined' ? {} : JSON.parse(sessionStorage.getItem(storageKey) || '{}') as Record<string, ChannelBusinessTypeScope[]>;
  if (saved[channelCode]) return saved[channelCode];
  const record = typeof sessionStorage === 'undefined' ? undefined : getCreatedIntegrationRecord(channelCode);
  const source = record
    ? record.partyScopes.flatMap(party => party.capabilities)
    : routingDemoProfileScopes(channelCode).map(scope => ({ businessType: scope.businessType, integrationType: 'CONFIG' as const, countries: scope.countries }));
  const rows = new Map<string, ChannelBusinessTypeScope>();
  source.forEach(capability => {
    const existing = rows.get(capability.businessType);
    rows.set(capability.businessType, {
      bt: capability.businessType,
      mode: capability.integrationType,
      countries: [...new Set([...(existing?.countries ?? []), ...capability.countries])],
      operator: 'Current User',
      operationTime: '2026-12-23 10:00:00',
    });
  });
  return rows.size || record ? [...rows.values()] : [{ bt: 'WALLET_DEBIT', mode: 'CONFIG', countries: ['TZ'], operator: 'Current User', operationTime: '2026-08-24 07:33:39' }];
}

export function saveChannelBusinessTypeScopes(channelCode: string, scopes: ChannelBusinessTypeScope[]) {
  const saved = JSON.parse(sessionStorage.getItem(storageKey) || '{}');
  sessionStorage.setItem(storageKey, JSON.stringify({ ...saved, [channelCode]: scopes }));
}
