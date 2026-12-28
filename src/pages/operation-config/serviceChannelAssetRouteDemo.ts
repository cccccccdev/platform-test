export type AssetRouteFilters = {
  serviceChannel?: string; businessType?: string; service?: string; party?: string; country?: string; status?: string;
  sourceCurrency?: string; sourceChain?: string; targetCurrency?: string; targetChain?: string; institutionCode?: string;
};
export const defaultAssetRouteFilters = { businessType: 'STABLECOIN', service: 'PAY_OUT', party: 'ONELOOP', country: 'GSA' };
