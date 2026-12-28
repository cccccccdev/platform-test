export const ASSET_ROUTE_ABILITIES = ['ON_RAMP', 'OFF_RAMP', 'PAY_OUT'] as const;
export type AssetRouteAbility = typeof ASSET_ROUTE_ABILITIES[number];

export function supportsAssetRoute(businessType: string, ability: string): ability is AssetRouteAbility {
  return businessType === 'STABLECOIN' && (ASSET_ROUTE_ABILITIES as readonly string[]).includes(ability);
}
