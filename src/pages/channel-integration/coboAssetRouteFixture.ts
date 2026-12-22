// DAILY Channel Info records backing the manually imported routing example.
export const coboAssetRouteScope = { channel: 'COBO', cloud: 'ONELOOP_INFRA', environment: 'DAILY', businessType: 'STABLECOIN', ability: 'PAY_OUT', country: 'GSA' } as const;

export const coboPayoutAssetRoutes = [
  { id: 'cobo-one-payout-1', sourceCurrency: 'USDT', sourceChain: 'ETH', targetCurrency: 'USDT', targetChain: 'TRON', decimal: 2 },
  { id: 'cobo-one-payout-2', sourceCurrency: 'USDT', sourceChain: 'ETH', targetCurrency: 'USDT', targetChain: 'ETH', decimal: 2 },
  { id: 'cobo-one-payout-3', sourceCurrency: 'USDC', sourceChain: 'ETH', targetCurrency: 'USDC', targetChain: 'ETH', decimal: 2 },
  { id: 'cobo-one-payout-4', sourceCurrency: 'USDT', sourceChain: 'TRON', targetCurrency: 'USDT', targetChain: 'ETH', decimal: 2 },
  { id: 'cobo-one-payout-5', sourceCurrency: 'USDT', sourceChain: 'TRON', targetCurrency: 'USDT1', targetChain: 'TTRON', decimal: 30,
    minSourceAmount: '10.000000000000000000000000000001', maxSourceAmount: '10000000000000.000000000000000001' },
].map((route, index) => ({ ...route, businessType: coboAssetRouteScope.businessType, ability: coboAssetRouteScope.ability,
  country: coboAssetRouteScope.country, institutionCode: 'ALL', operator: 'system',
  operationTime: index === 4 ? '2026-09-09 16:44:06' : '2026-10-19 15:42:08' }));
