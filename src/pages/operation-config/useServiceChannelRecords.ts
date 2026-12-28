import { normalizeEnv, matchesRoutingScope, supportsCountry, useRoutingServiceSupportStore } from '../channel-integration/routingServiceSupportStore';
import type { RoutingScope } from '../basic-info/routingCloudStore';
import { operationRowKey, useServiceChannelOperations, type OperationEnvironment } from './serviceChannelOperationDemo';

export function useServiceChannelRecords(environment: OperationEnvironment, country: string, scope?: RoutingScope) {
  const saved = useServiceChannelOperations(state => state.rowsByEnvironment[environment]);
  const { channels, bindings } = useRoutingServiceSupportStore();
  const keys = new Set<string>();
  for (const binding of bindings) {
    const channel = channels.find(item => item.id === binding.channelId);
    if (!channel || normalizeEnv(channel.environment) !== environment ||
        (scope && !matchesRoutingScope(channel, scope)) || !supportsCountry(channel, binding, country)) continue;
    keys.add(operationRowKey({
      serviceChannel: channel.code, party: channel.party, country, businessType: binding.businessType,
      service: binding.service, ability: binding.ability, cloud: channel.cloud, routeEnabled: false,
    }));
  }
  return (saved ?? []).filter(record => keys.has(operationRowKey(record)));
}
