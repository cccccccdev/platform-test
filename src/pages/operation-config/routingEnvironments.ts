import type { RoutingEnvironment } from '../basic-info/routingCloudStore';

// Temporary account allowlist until the platform supports role assignments.
const nonProductionAccountIds = new Set<string>([]);

export function routingEnvironmentsFor(accountId: string): RoutingEnvironment[] {
  return nonProductionAccountIds.has(accountId) ? ['DAILY', 'UAT', 'PROD'] : ['PROD'];
}
