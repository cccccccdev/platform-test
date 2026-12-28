import { supportsAssetRoute } from './assetRouteAbilities';
import { getChannelBusinessTypeScopes } from './channelBusinessTypeScope';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useChannelInstitutionStore } from './channelInstitutionStore';
import { ROUTING_DEMO_CHANNEL, routingDemoAssetRoutes } from './routingDemoFixture';
import { coboPayoutAssetRoutes } from './coboAssetRouteFixture';
import { useServiceChannelOperations, type OperationEnvironment, type ServiceChannelOperation } from '../operation-config/serviceChannelOperationDemo';
import { tenantForParty, type RoutingScope } from '../basic-info/routingCloudStore';

export type ChannelScope = { channel: string; cloud: string; environment: string };
export type ServiceChannelRecord = ChannelScope & { id: string; code: string; party: string; operator: string; operationTime: string };
export type ServiceBinding = { id: string; channelId: string; businessType: string; service: string; ability: string };
export type SupportSource = { id: string; kind: 'institution' | 'asset'; country: string; institutionCode: string; institutionName?: string; sourceCurrency?: string; sourceChain?: string; targetCurrency?: string; targetChain?: string; decimal?: number; minSourceAmount?: string; maxSourceAmount?: string };
export type SupportRelation = SupportSource & { key: string; bindingId: string; routeEnabled: boolean; pendingStatus?: boolean; operator?: string; operationTime: string };
export function canRemoveSupport(row: SupportRelation) {
  return !row.routeEnabled && row.pendingStatus === undefined;
}

export function supportKind(bt: string, ability: string): SupportSource['kind'] {
  return supportsAssetRoute(bt, ability) ? 'asset' : 'institution';
}

export function supportsCountry(channel: ServiceChannelRecord, binding: ServiceBinding, country: string) {
  return getChannelBusinessTypeScopes(channel.channel).some(scope =>
    scope.bt === binding.businessType && scope.countries.includes(country));
}

const time = () => new Date().toISOString().slice(0,19).replace('T',' ');
export const normalizeEnv = (env: string) => env === 'PRE' ? 'UAT' : env;
export const channelId = (scope: ChannelScope, code: string) => JSON.stringify([scope.channel,scope.cloud,normalizeEnv(scope.environment),code]);
export const bindingId = (channel: string, bt: string, service: string) => JSON.stringify([channel,bt,service]);
export const matchesScope = (channel: ServiceChannelRecord, scope: ChannelScope) => channel.channel === scope.channel && channel.cloud === scope.cloud && normalizeEnv(channel.environment) === normalizeEnv(scope.environment);
export const matchesRoutingScope = (channel: ServiceChannelRecord, scope: RoutingScope) => channel.cloud === scope.cloud && normalizeEnv(channel.environment) === scope.environment && tenantForParty(channel.party) === scope.tenant;
const makeChannel = (scope: ChannelScope, code: string, party: string): ServiceChannelRecord => ({ ...scope, environment: normalizeEnv(scope.environment), id: channelId(scope,code), code, party, operator:'System',operationTime:'2026-12-22 10:00:00' });
const makeBinding = (channel: ServiceChannelRecord, bt: string, service: string, ability: string): ServiceBinding => ({ id: bindingId(channel.id,bt,service), channelId: channel.id, businessType:bt,service,ability });
const cobo = makeChannel({channel:'COBO',cloud:'ONELOOP_INFRA',environment:'DAILY'},'COBO','ONELOOP');
const coboTwo = makeChannel({channel:'COBO',cloud:'ONELOOP_INFRA',environment:'DAILY'},'COBO_SECONDARY','ONELOOP');
const coboProd = makeChannel({channel:'COBO',cloud:'ALIYUN',environment:'DAILY'},'COBO','ONELOOP');
const bank = makeChannel({channel:'PAYSTACK_NG',cloud:'ALIYUN',environment:'DAILY'},'PAYSTACK_NG','PalmPay GH');
const bankProd = makeChannel({channel:'PAYSTACK_NG',cloud:'ALIYUN',environment:'PROD'},'PAYSTACK_NG','PalmPay GH');
const pos = makeChannel({channel:'NIBSS',cloud:'ALIYUN',environment:'PROD'},'Nibss#STANBIC#FIDESIC#Switch_Auto','PALMPAY');
const channels = [cobo,coboTwo,coboProd,bank,bankProd,pos];
const bindings = [makeBinding(cobo,'STABLECOIN','PAY_OUT','PAY_OUT'),makeBinding(coboTwo,'STABLECOIN','PAY_OUT','PAY_OUT'),makeBinding(coboProd,'STABLECOIN','PAY_OUT','PAY_OUT'),makeBinding(bank,'BANK_ACCOUNT_CREDIT','TRANSFER','TRANSFER_INTER'),makeBinding(bankProd,'BANK_ACCOUNT_CREDIT','TRANSFER','TRANSFER_INTER'),makeBinding(pos,'POS','PURCHASE','PURCHASE')];
const relationKey = (binding: string, source: SupportSource) => JSON.stringify([binding,source.kind,source.country,source.id]);
const relation = (binding: string, source: SupportSource): SupportRelation => ({ ...source,key:relationKey(binding,source),bindingId:binding,routeEnabled:false,operator:'System',operationTime:time() });
const initialSupport = [...coboPayoutAssetRoutes.slice(0,2).map(r => relation(bindings[0].id,{...r,kind:'asset'})), ...useChannelInstitutionStore.getState().records.filter(r=>r.channelCode==='PAYSTACK_NG'&&['paystack-0','paystack-1'].some(id=>r.id.startsWith(id))).map(r=>relation(r.environment==='PROD'?bindings[4].id:bindings[3].id,{...r,kind:'institution'})),...useChannelInstitutionStore.getState().records.filter(r=>r.channelCode==='NIBSS'&&r.environment==='PROD').flatMap(r=>(r.institutionCode==='000020'?['AFRIGO','VERVE']:['AFRIGO','VERVE','MASTERCARD','VISA']).map(scheme=>({...relation(bindings[5].id,{...r,id:`${r.id}#${scheme}`,institutionCode:`${r.institutionCode}#${scheme}`,kind:'institution'}),routeEnabled:true})))];

const demoChannels = ['DAILY','PROD'].flatMap(environment => [
  makeChannel({channel:ROUTING_DEMO_CHANNEL,cloud:'ALIYUN',environment},'DEMO_TRANSFER_PRIMARY','PALMPAY'),
  makeChannel({channel:ROUTING_DEMO_CHANNEL,cloud:'ALIYUN',environment},'DEMO_TRANSFER_SECONDARY','PALMPAY'),
  makeChannel({channel:ROUTING_DEMO_CHANNEL,cloud:'ALIYUN',environment},'RoutingDemo#STANBIC#FIDESIC#Switch_Auto','PALMPAY'),
  makeChannel({channel:ROUTING_DEMO_CHANNEL,cloud:'ONELOOP_INFRA',environment},'DEMO_PAYOUT_PRIMARY','ONELOOP'),
  makeChannel({channel:ROUTING_DEMO_CHANNEL,cloud:'ONELOOP_INFRA',environment},'DEMO_PAYOUT_SECONDARY','ONELOOP'),
]);
// Seed full POS service channels so both Operation Config views read the same bindings.
const acquirerExamples = [
  'Nibss#STANBIC#DemoPTSP#DemoProcessor',
  'Nibss#UBA#FIDESIC#Switch_Auto',
  'Nibss#ACCESS#FIDESIC#Switch_Auto',
  'Nibss#ZENITH#FIDESIC#Switch_Auto',
  'Nibss#GTB#FIDESIC#Switch_Auto',
  'Nibss#FCMB#FIDESIC#Switch_Auto',
  'Nibss#FIDELITY#FIDESIC#Switch_Auto',
  'Nibss#WEMA#FIDESIC#Switch_Auto',
  'Nibss#STERLING#FIDESIC#Switch_Auto',
  'Interswitch#ACCESS#FIDESIC#Switch_Auto',
  'Interswitch#FCMB#FIDESIC#Switch_Auto',
  'Coralpay#FIDELITY#FIDESIC#Switch_Auto',
  'ISO#ACCESS#FIDESIC#Switch_Auto',
  'GTB#GTB#FIDESIC#Switch_Auto',
].map(code => makeChannel({ channel: ROUTING_DEMO_CHANNEL, cloud: pos.cloud, environment: 'PROD' }, code, pos.party));
const demoBindings = [...demoChannels, ...acquirerExamples].map(channel => channel.code.startsWith('DEMO_PAYOUT')
  ? makeBinding(channel,'STABLECOIN','PAY_OUT','PAY_OUT')
  : channel.code.includes('#') ? makeBinding(channel,'POS','PURCHASE','PURCHASE')
    : makeBinding(channel,'BANK_ACCOUNT_CREDIT','TRANSFER','TRANSFER_INTER'));
const demoRelations = demoBindings.flatMap(binding => {
  const channel=demoChannels.find(item=>item.id===binding.channelId);
  if (!channel) return [];
  if(channel.code.endsWith('SECONDARY'))return [];
  if(binding.businessType==='STABLECOIN')return routingDemoAssetRoutes.slice(0,2).map((route,index)=>({...relation(binding.id,{...route,kind:'asset'}),routeEnabled:index===0}));
  const sources=useChannelInstitutionStore.getState().records.filter(row=>row.channelCode===ROUTING_DEMO_CHANNEL&&row.environment===channel.environment&&row.bt===binding.businessType&&row.ability===binding.ability);
  if(binding.businessType==='POS')return sources.flatMap(source=>['VISA','VERVE'].map(scheme=>({...relation(binding.id,{...source,id:`${source.id}#${scheme}`,institutionCode:`${source.institutionCode}#${scheme}`,kind:'institution'}),routeEnabled:true})));
  return sources.slice(0,2).map((source,index)=>({...relation(binding.id,{...source,kind:'institution'}),routeEnabled:index===0}));
});

function routingRows(channel: ServiceChannelRecord, binding: ServiceBinding) {
  const environment = normalizeEnv(channel.environment) as OperationEnvironment;
  const countries = getChannelBusinessTypeScopes(channel.channel).find(scope => scope.bt === binding.businessType)?.countries ?? [];
  return countries.map((country): ServiceChannelOperation & { environment: OperationEnvironment } => ({
    environment,
    serviceChannel: channel.code,
    party: channel.party,
    country,
    businessType: binding.businessType,
    service: binding.service,
    ability: binding.ability,
    cloud: channel.cloud,
    routeEnabled: false,
    operator: 'System',
    operationTime: time(),
  }));
}

export const useRoutingServiceSupportStore = create<{
  channels: ServiceChannelRecord[]; bindings: ServiceBinding[]; relations: SupportRelation[];
  removedRelations: { relation: SupportRelation; removedAt: string }[];
  addChannel: (scope: ChannelScope, code: string, party: string) => void;
  addBinding: (channel: ServiceChannelRecord, bt: string, service: string, ability: string) => void;
  addRelations: (targetIds: string[], source: SupportSource) => void;
  refreshSource: (scope: ChannelScope, bt: string, ability: string, source: SupportSource) => void;
  removeRelation: (key: string) => void;
  removeRelations: (keys: string[]) => void;
  updateStatus: (keys: string[], enabled: boolean) => void;
}>()(persist((set,get) => ({ channels:[...channels,...demoChannels,...acquirerExamples],bindings:[...bindings,...demoBindings],relations:[...initialSupport,...demoRelations],removedRelations:[],
  addChannel: (scope, code, party) => { const record=makeChannel(scope,code,party); if(get().channels.some(x=>x.id===record.id)) throw new Error('Service Channel already exists.'); set(s=>({channels:[...s.channels,record]})); },
  addBinding: (channel,bt,service,ability) => {
    const record=makeBinding(channel,bt,service,ability);
    if(get().bindings.some(x=>x.id===record.id)) throw new Error('Only one Ability can be selected for a Service.');
    const rows = routingRows(channel, record);
    if (!rows.length) throw new Error('The Business Type has no configured Country.');
    set(s=>({bindings:[...s.bindings,record]}));
    useServiceChannelOperations.getState().addServiceChannelRows(rows);
  },
  addRelations: (targetIds, source) => set(state => {
    const added = [...new Set(targetIds)].flatMap(id => {
      const binding = state.bindings.find(item => item.id === id);
      const channel = state.channels.find(item => item.id === binding?.channelId);
      if (!binding || !channel || supportKind(binding.businessType, binding.ability) !== source.kind ||
          !supportsCountry(channel, binding, source.country) ||
          state.relations.some(item => item.key === relationKey(id, source))) return [];
      return [relation(id, source)];
    });
    return { relations: [...state.relations, ...added] };
  }),
  refreshSource: (scope,bt,ability,source) => set(s=>({relations:s.relations.map(r=> { const binding=s.bindings.find(b=>b.id===r.bindingId); const channel=s.channels.find(c=>c.id===binding?.channelId); return r.id===source.id&&r.kind===source.kind&&binding?.businessType===bt&&binding.ability===ability&&channel&&matchesScope(channel,scope)?{...r,...source}:r; })})),
  removeRelation: key => get().removeRelations([key]),
  removeRelations: keys => {
    const selectedKeys = new Set(keys);
    const selected = get().relations.filter(row => selectedKeys.has(row.key));
    if (!selected.length) return;
    if (selected.length !== selectedKeys.size) throw new Error('One or more selected relations no longer exist. Refresh the selection.');
    if (selected.some(row => !canRemoveSupport(row))) {
      throw new Error('Turn off the corresponding Operation Config status and complete review before deleting.');
    }
    const removedAt = time();
    set(state => ({
      relations: state.relations.filter(row => !selectedKeys.has(row.key)),
      removedRelations: [...state.removedRelations, ...selected.map(row => ({ relation: row, removedAt }))],
    }));
  },
  updateStatus: (keys,enabled) => { const current=get(); const chosen=current.relations.filter(r=>keys.includes(r.key)); if(chosen.some(r=>r.pendingStatus!==undefined)) throw new Error('A configuration is under review.'); set(s=>({relations:s.relations.map(r=>{ if(!keys.includes(r.key)||r.routeEnabled===enabled)return r; const b=s.bindings.find(x=>x.id===r.bindingId); const c=s.channels.find(x=>x.id===b?.channelId); return c?.environment==='PROD'?{...r,pendingStatus:enabled}:{...r,routeEnabled:enabled,operator:'Current User',operationTime:time()}; })})); },
}), {
  name: 'routing-service-support-v2',
  version: 2,
  migrate: (persisted, version) => {
    const previous = persisted as { channels?: ServiceChannelRecord[]; bindings?: ServiceBinding[]; relations?: SupportRelation[] };
    const oldChannels = previous.channels ?? channels;
    const oldBindings = previous.bindings ?? bindings;
    const oldRelations = previous.relations ?? initialSupport;
    return {
      ...previous,
      channels: [...oldChannels, ...[...demoChannels, ...acquirerExamples].filter(row => !oldChannels.some(item => item.id === row.id))],
      bindings: [...oldBindings, ...demoBindings.filter(row => !oldBindings.some(item => item.id === row.id))],
      relations: version < 1 ? [...oldRelations, ...demoRelations.filter(row => !oldRelations.some(item => item.key === row.key))] : oldRelations,
    };
  },
}));
if(typeof window!=='undefined')window.addEventListener('storage',event=>{if(event.key==='routing-service-support-v2')void useRoutingServiceSupportStore.persist.rehydrate();});

// Backfill existing demo bindings created before Add Service wrote routing rows.
const initialRoutingSupport = useRoutingServiceSupportStore.getState();
const initialRows = initialRoutingSupport.bindings.flatMap(binding => {
  const channel = initialRoutingSupport.channels.find(item => item.id === binding.channelId);
  return channel ? routingRows(channel, binding) : [];
});
try {
  useServiceChannelOperations.getState().addServiceChannelRows(initialRows);
} catch (error) {
  // Zustand updates memory before persisting. Keep the list readable if storage is full.
  if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error;
  console.warn('Service Channel demo rows are available in memory only. Local storage is full.', error);
}

export function getSyncTargets(scope: ChannelScope, bt: string, ability: string, country: string, kind: SupportSource['kind']) {
  if (supportKind(bt, ability) !== kind) return [];
  const { channels, bindings } = useRoutingServiceSupportStore.getState();
  return bindings.filter(binding => binding.businessType === bt && binding.ability === ability).flatMap(binding => {
    const channel = channels.find(item => item.id === binding.channelId);
    return channel && matchesScope(channel, scope) && supportsCountry(channel, binding, country) ? [{binding, channel}] : [];
  });
}
export function projectRoutingRelations(scope: RoutingScope, channels: ServiceChannelRecord[], bindings: ServiceBinding[], relations: SupportRelation[]) {
  return relations.filter(r=>r.country===scope.country).flatMap(r=>{const binding=bindings.find(b=>b.id===r.bindingId);const channel=channels.find(c=>c.id===binding?.channelId);return binding&&channel&&matchesRoutingScope(channel,scope)?[{...r,serviceChannel:channel.code,party:channel.party,service:binding.service,businessType:binding.businessType,ability:binding.ability,cloud:channel.cloud,environment:scope.environment}]:[];});
}
