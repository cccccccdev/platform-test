import type { RoutingScope } from '../basic-info/routingCloudStore';

export type OperationScope = Pick<RoutingScope, 'country' | 'tenant' | 'environment'>;

export function inOperationScope(record: OperationScope, scope: OperationScope) {
  return record.country === scope.country && record.tenant === scope.tenant && record.environment === scope.environment;
}
