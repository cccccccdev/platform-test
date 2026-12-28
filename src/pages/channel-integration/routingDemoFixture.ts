export const ROUTING_DEMO_CHANNEL = 'ROUTING_DEMO';
export const routingDemoTime = '2026-12-23 10:00:00';
export const routingDemoAssetRoutes = [
  { id: 'routing-demo-payout-usdt-eth-tron', sourceCurrency: 'USDT', sourceChain: 'ERC20', targetCurrency: 'USDT', targetChain: 'TRC20', decimal: 6, minSourceAmount: '10.000000', maxSourceAmount: '100000.000000' },
  { id: 'routing-demo-payout-usdc-eth', sourceCurrency: 'USDC', sourceChain: 'ERC20', targetCurrency: 'USDC', targetChain: 'ERC20', decimal: 6, minSourceAmount: '5.000000', maxSourceAmount: '50000.000000' },
  { id: 'routing-demo-payout-usdt-tron-eth', sourceCurrency: 'USDT', sourceChain: 'TRC20', targetCurrency: 'USDT', targetChain: 'ERC20', decimal: 6, minSourceAmount: '20.000000', maxSourceAmount: '100000.000000' },
].map(route => ({ ...route, businessType: 'STABLECOIN' as const, ability: 'PAY_OUT', country: 'GSA' as const, institutionCode: 'ALL', operator: 'Demo', operationTime: routingDemoTime }));
