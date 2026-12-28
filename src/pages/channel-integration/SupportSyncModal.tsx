import { Button, Modal, Select, Space, Table, Tag } from 'antd';
import { useState } from 'react';
import { useInstitutionReferenceStore } from '../basic-info/institutionReferenceData';
import { getSyncTargets, useRoutingServiceSupportStore, type ChannelScope, type SupportSource } from './routingServiceSupportStore';
export type SyncRequest = { scope: ChannelScope; businessType: string; ability: string; source: SupportSource };
export default function SupportSyncModal({request,onClose}:{request:SyncRequest;onClose:()=>void}) {
  const [selected,setSelected]=useState<string[]>([]);
  const [schemes,setSchemes]=useState<string[]>([]);
  const pos=request.businessType==='POS'&&request.source.kind==='institution';
  const schemeOptions=useInstitutionReferenceStore(s=>s.records).filter(r=>r.country===request.source.country&&r.institutionTypes.includes('CARD_SCHEME')).map(r=>({value:r.code,label:r.name}));
  const {relations,addRelations}=useRoutingServiceSupportStore();
  const rows=getSyncTargets(request.scope,request.businessType,request.ability,request.source.country, request.source.kind);
  const already=(id:string)=>!pos&&relations.some(r=>r.bindingId===id&&r.kind===request.source.kind&&r.id===request.source.id&&r.country===request.source.country);
  return <Modal title="Synchronize to Service Channels" open width={900} className="service-channel-support-modal" onCancel={onClose} footer={<div className="service-channel-support-footer"><span>{selected.length} selected</span><Space><Button onClick={onClose}>Skip</Button><Button type="primary" disabled={!selected.length||(pos&&!schemes.length)} onClick={()=>{if(pos)schemes.forEach(scheme=>addRelations(selected,{...request.source,id:`${request.source.id}#${scheme}`,institutionCode:`${request.source.institutionCode}#${scheme}`}));else addRelations(selected,request.source);onClose();}}>Synchronize</Button></Space></div>}>
    <div className="service-channel-support-context">
      <span className="flow-groups-channel">Business Type: {request.businessType}</span>
      <span className="flow-groups-channel">Ability: {request.ability}</span>
      <span className="flow-groups-channel">Country: {request.source.country}</span>
      <span className="flow-groups-channel">{request.source.kind === 'asset' ? 'Asset Route' : 'Institution'}: {request.source.kind === 'asset' ? `${request.source.sourceCurrency} ${request.source.sourceChain ?? ''} → ${request.source.targetCurrency} ${request.source.targetChain ?? ''}` : request.source.institutionName ?? request.source.institutionCode}</span>
    </div>
    <p className="service-channel-sync-description">Select the Service Channel + Service destinations. New routing records start with status OFF.</p>
    {pos&&<Space style={{marginBottom:16}}>Card Scheme<Select mode="multiple" style={{width:300}} value={schemes} onChange={setSchemes} options={schemeOptions}/></Space>}
    <Table size="middle" className="service-channel-standard-table" rowKey={r=>r.binding.id} dataSource={rows} pagination={false} rowSelection={{selectedRowKeys:selected,onChange:keys=>setSelected(keys.map(String)),getCheckboxProps:r=>({disabled:already(r.binding.id)})}} columns={[
      {title:'Service Channel',render:(_,r)=>r.channel.code},{title:'Party',render:(_,r)=>r.channel.party},{title:'Service',render:(_,r)=>r.binding.service},{title:'Ability',render:(_,r)=>r.binding.ability},{title:'Status',render:(_,r)=>already(r.binding.id)?<Tag color="green">Added</Tag>:'Available'}]}/>
  </Modal>;
}
