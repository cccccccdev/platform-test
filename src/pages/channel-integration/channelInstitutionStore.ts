import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { ROUTING_DEMO_CHANNEL, routingDemoTime } from './routingDemoFixture';

export interface ChannelInstitutionMapping {
  id: string;
  channelCode: string;
  cloud?: string;
  environment?: string;
  bt: string;
  ability: string;
  country: string;
  institutionCountry: string;
  institutionCode: string;
  institutionName: string;
  channelInstitutionCode?: string;
  channelInstitutionName?: string;
  operator: string;
  operationTime: string;
}

const paystackInstitutionSeeds: Array<[string, string, string | undefined, string | undefined]> = [
  ['GTBANK_NG', 'GUARANTY TRUST BANK', '058', 'Guaranty Trust Bank'],
  ['ZENITH_NG', 'ZENITH BANK', '057', 'Zenith Bank'],
  ['ACCESS_NG', 'ACCESS BANK', '044', 'Access Bank'],
  ['UBA_NG', 'UNITED BANK FOR AFRICA', '033', 'United Bank for Africa'],
  ['FIRST_BANK_NG', 'FIRST BANK OF NIGERIA', undefined, undefined],
];

const initialMappings: ChannelInstitutionMapping[] = paystackInstitutionSeeds.map(([institutionCode, institutionName, channelInstitutionCode, channelInstitutionName], index) => ({
  id: `paystack-${index}`,
  channelCode: 'PAYSTACK_NG',
  bt: 'BANK_ACCOUNT_CREDIT',
  ability: 'TRANSFER_INTER',
  country: 'NG',
  institutionCountry: 'NG',
  institutionCode,
  institutionName,
  channelInstitutionCode,
  channelInstitutionName,
  operator: 'Bailly',
  operationTime: '2026-08-19 03:53:28',
})).concat([
  ...[['000016','First Bank Of Nigeria'],['000009','Citibank Nigeria'],['000020','HERITAGE BANK']].map(([institutionCode,institutionName])=>({id:`nibss-pos-${institutionCode}`,channelCode:'NIBSS',bt:'POS',ability:'PURCHASE',country:'NG',institutionCountry:'NG',institutionCode,institutionName,channelInstitutionCode:institutionCode,channelInstitutionName:institutionName,operator:'Demo',operationTime:'2026-12-22 10:00:00'})),
  { id: 'cobo-onramp-nedbank', channelCode: 'COBO', bt: 'STABLECOIN', ability: 'ON_RAMP', country: 'GSA', institutionCountry: 'GSA', institutionCode: '198765', institutionName: 'NEDBANK LIMITED', channelInstitutionCode: 'NEDBANK', channelInstitutionName: 'Nedbank', operator: 'Current User', operationTime: '2026-09-05 10:00:00' },
  { id: 'cobo-offramp-nedbank', channelCode: 'COBO', bt: 'STABLECOIN', ability: 'OFF_RAMP', country: 'GSA', institutionCountry: 'GSA', institutionCode: '198765', institutionName: 'NEDBANK LIMITED', channelInstitutionCode: 'NEDBANK', channelInstitutionName: 'Nedbank', operator: 'Current User', operationTime: '2026-09-05 10:00:00' },
]);

const demoInstitutionMappings: ChannelInstitutionMapping[] = ['DAILY','PROD'].flatMap(environment => [
  ...paystackInstitutionSeeds.slice(0,3).map(([institutionCode,institutionName,channelInstitutionCode,channelInstitutionName])=>({
    id:`routing-demo-bank-${environment}-${institutionCode}`,channelCode:ROUTING_DEMO_CHANNEL,cloud:'ALIYUN',environment,
    bt:'BANK_ACCOUNT_CREDIT',ability:'TRANSFER_INTER',country:'NG',institutionCountry:'NG',institutionCode,institutionName,
    channelInstitutionCode,channelInstitutionName,operator:'Demo',operationTime:routingDemoTime,
  })),
  ...['TRANSFER_INTRA','CUSTOMER_VALIDATION_INTER','CUSTOMER_VALIDATION_INTRA'].flatMap(ability=>paystackInstitutionSeeds.slice(0,2).map(([institutionCode,institutionName,channelInstitutionCode,channelInstitutionName])=>({
    id:`routing-demo-bank-${environment}-${ability}-${institutionCode}`,channelCode:ROUTING_DEMO_CHANNEL,cloud:'ALIYUN',environment,
    bt:'BANK_ACCOUNT_CREDIT',ability,country:'NG',institutionCountry:'NG',institutionCode,institutionName,
    channelInstitutionCode,channelInstitutionName,operator:'Demo',operationTime:routingDemoTime,
  }))),
  ...[['000016','First Bank Of Nigeria'],['000009','Citibank Nigeria']].map(([institutionCode,institutionName])=>({
    id:`routing-demo-pos-${environment}-${institutionCode}`,channelCode:ROUTING_DEMO_CHANNEL,cloud:'ALIYUN',environment,
    bt:'POS',ability:'PURCHASE',country:'NG',institutionCountry:'NG',institutionCode,institutionName,
    channelInstitutionCode:institutionCode,channelInstitutionName:institutionName,operator:'Demo',operationTime:routingDemoTime,
  })),
]);

interface ChannelInstitutionStore {
  records: ChannelInstitutionMapping[];
  save: (record: ChannelInstitutionMapping) => void;
}

export const useChannelInstitutionStore = create<ChannelInstitutionStore>()(persist((set) => ({
  records: [...initialMappings.flatMap(row => ['PAYSTACK_NG','NIBSS'].includes(row.channelCode) ? ['DAILY','PROD'].map(environment=>({...row,id:`${row.id}:${environment}`,cloud:'ALIYUN',environment})) : [row]), ...demoInstitutionMappings],
  save: (record) => set((state) => ({ records: state.records.some((item) => item.id === record.id) ? state.records.map((item) => item.id === record.id ? record : item) : [record, ...state.records] })),
}), { name: 'routing-channel-institutions-v1', version:2, migrate: persisted => { const previous=persisted as Partial<ChannelInstitutionStore>; const existing=previous.records??[]; return {...previous,records:[...existing,...demoInstitutionMappings.filter(r=>!existing.some(x=>x.id===r.id))]}; } }));
if(typeof window!=='undefined')window.addEventListener('storage',event=>{if(event.key==='routing-channel-institutions-v1')void useChannelInstitutionStore.persist.rehydrate();});
