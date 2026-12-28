import { Button, Collapse, Empty, Form, Input, Modal, Select, Space, Table, Tabs, Tag, message } from 'antd';
import { useState } from 'react';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { mockChannels } from '../../mock/data';
import { useServiceStore } from '../basic-info/serviceStore';
import { useInstitutionReferenceStore } from '../basic-info/institutionReferenceData';
import { useChannelInstitutionStore } from './channelInstitutionStore';
import { useAssetRouteStore } from './ChannelInfoAssetRoutePage';
import { canRemoveSupport, supportKind, matchesScope, normalizeEnv, useRoutingServiceSupportStore, type ServiceBinding, type SupportSource } from './routingServiceSupportStore';
import type { ConfigAbility } from './types';
import { getChannelBusinessTypeScopes } from './channelBusinessTypeScope';
const options=(values:string[])=>[...new Set(values)].map(value=>({value,label:value}));
export default function ChannelInfoServiceChannelPage({channelCode,cloud,env,configuredAbilities,selectedCode,onSelect}:{channelCode:string;cloud:string;env:string;configuredAbilities:ConfigAbility[];selectedCode:string|null;onSelect:(code:string|null)=>void}) {
  const scope={channel:channelCode,cloud,environment:env};
  const {channels,bindings,relations,addChannel,addBinding,addRelations,removeRelations}=useRoutingServiceSupportStore();
  const services=useServiceStore(s=>s.records);
  const physical=mockChannels.find(c=>c.code===channelCode);
  const institutions = useInstitutionReferenceStore(state => state.records);
  const institutionRecords=useChannelInstitutionStore(s=>s.records);
  const assetsByScope=useAssetRouteStore(s=>s.recordsByScope);
  const list=channels.filter(c=>matchesScope(c,scope)); const selected=list.find(c=>c.code===selectedCode);
  const supported=configuredAbilities.filter(a=>a.versions.some(v=>v.badges.some(b=>b.cloud===cloud&&normalizeEnv(b.env)===normalizeEnv(env))));
  const [createOpen,setCreateOpen]=useState(false);const [serviceOpen,setServiceOpen]=useState(false);
  const [createForm]=Form.useForm<{code:string;party:string}>();const [serviceForm]=Form.useForm<{businessType:string;service:string;ability:string}>();
  const bt=Form.useWatch('businessType',serviceForm);const service=Form.useWatch('service',serviceForm);
  const availableServices=(services[bt??'']??[]).filter(s=>s.capabilityReferences?.some(r=>supported.some(a=>a.bt===bt&&a.ability===r.ability)));
  const hasService=(name:string)=>bindings.some(b=>b.channelId===selected?.id&&b.businessType===bt&&b.service===name);
  const availableAbilities=(availableServices.find(s=>s.name===service)?.capabilityReferences??[]).filter(r=>supported.some(a=>a.bt===bt&&a.ability===r.ability)).map(r=>r.ability);
  const [support,setSupport]=useState<{binding:ServiceBinding;kind:'institution'|'asset'}>();const [country,setCountry]=useState<string>();const [picked,setPicked]=useState<string[]>([]);
  const [supportTab,setSupportTab]=useState<'supported'|'available'>('supported');
  const [messageApi,context]=message.useMessage();
  const businessTypeScopes = getChannelBusinessTypeScopes(channelCode);
  const countriesForBusinessType = (businessType: string) => businessTypeScopes.find(item => item.bt === businessType)?.countries ?? [];
  const supportCountries = support ? countriesForBusinessType(support.binding.businessType) : [];
  const selectedBindings = bindings.filter(binding => binding.channelId === selected?.id);

  const bindingGroups = [...new Set(selectedBindings.map(binding => binding.businessType))];

  function supportCandidates(): SupportSource[] {
    if (!support || !country || !supportCountries.includes(country)) return [];
    const { businessType, ability } = support.binding;
    if (support.kind === 'asset') {
      const routes = assetsByScope[`${channelCode}::${cloud}::${env}::${ability}`] ?? [];
      return routes.filter(row => row.country === country && row.businessType === businessType && row.ability === ability)
        .map(row => ({ ...row, kind: 'asset' }));
    }
    const records = institutionRecords.filter(row => row.channelCode === channelCode && row.bt === businessType &&
      row.ability === ability && row.country === country && (!row.cloud || row.cloud === cloud) &&
      (!row.environment || normalizeEnv(row.environment) === normalizeEnv(env)));
    if (businessType !== 'POS') return records.map(row => ({ ...row, kind: 'institution' }));
    const schemes = institutions.filter(row => row.institutionTypes.includes('CARD_SCHEME') && row.country === country);
    return records.flatMap(row => schemes.map(scheme => ({
      ...row, id: `${row.id}#${scheme.code}`, institutionCode: `${row.institutionCode}#${scheme.code}`, kind: 'institution' as const,
    })));
  }

  const existing = relations.filter(row => row.bindingId === support?.binding.id && row.kind === support?.kind && row.country === country);
  const supportedIds = new Set(existing.map(row => row.id));
  const available = supportCandidates().filter(row => !supportedIds.has(row.id));
  const supportedTab = supportTab === 'supported';
  const supportRows = supportedTab ? existing : available;
  const selectable = new Set((supportedTab ? existing.filter(canRemoveSupport) : available).map(row => row.id));
  const selectedIds = picked.filter(id => selectable.has(id));

  function openSupport(binding: ServiceBinding) {
    setSupport({ binding, kind: supportKind(binding.businessType, binding.ability) });
    setCountry(countriesForBusinessType(binding.businessType)[0]);
    setSupportTab('supported');
    setPicked([]);
  }
  function addSelected() {
    if(!support)return;
    available.filter(row=>selectedIds.includes(row.id)).forEach(row=>addRelations([support.binding.id],row));
    setPicked([]);
    messageApi.success('Selected records added.');
  }
  function deleteSelected() {
    const keys = existing.filter(row=>selectedIds.includes(row.id)).map(row=>row.key);
    if (!keys.length) return;
    Modal.confirm({
      title: `Delete ${keys.length} selected ${support?.kind==='asset'?'Asset Route':'Institution'} relation${keys.length===1?'':'s'}?`,
      content: 'The selected relations will also be removed from Operation Config.',
      okText: 'Delete', okButtonProps: { danger: true },
      onOk: () => {
        try { removeRelations(keys); setPicked([]); messageApi.success('Selected relations removed from Operation Config.'); }
        catch (error) { messageApi.error((error as Error).message); }
      },
    });
  }
  return <div className={selected ? "service-channel-detail" : "service-channel-list"}>{context}{!selected?<>
    <div className="service-channel-list-actions"><Button type="primary" icon={<PlusOutlined />} onClick={()=>{createForm.resetFields();setCreateOpen(true);}}>Create Service Channel</Button></div>
    <Table className="service-channel-standard-table" rowKey="id" dataSource={list} columns={[{title:'Service Channel',dataIndex:'code'},{title:'Party',dataIndex:'party'},{title:'Operator',dataIndex:'operator'},{title:'Operation Time',dataIndex:'operationTime'},{title:'Operation',render:(_,row)=><Button type="link" onClick={()=>onSelect(row.code)}>Config</Button>}]}/>
    <Modal title="Create Service Channel" open={createOpen} forceRender onCancel={()=>setCreateOpen(false)} onOk={()=>createForm.submit()}><Form form={createForm} layout="vertical" onFinish={v=>{try{addChannel(scope,v.code.trim(),v.party);setCreateOpen(false);}catch(e){messageApi.error((e as Error).message);}}}><Form.Item name="code" label="Service Channel" rules={[{required:true,whitespace:true}]}><Input/></Form.Item><Form.Item name="party" label="Party" rules={[{required:true}]}><Select options={options(physical?.party??[])}/></Form.Item></Form></Modal>
    </>:<><div className="service-channel-detail-context">
      <span className="flow-groups-channel">Service Channel: {selected.code}</span>
      <span className="flow-groups-channel">Party: {selected.party}</span>
      <span className="flow-groups-channel">Channel: {channelCode}</span>
    </div>
    <div className="service-channel-detail-toolbar"><h2>Supported Services</h2><Button type="primary" icon={<PlusOutlined />} onClick={()=>{serviceForm.resetFields();setServiceOpen(true);}}>Add Service</Button></div>
    {!selectedBindings.length ? <Empty description="No supported Service" /> :
      <Collapse className="service-channel-service-groups" defaultActiveKey={bindingGroups}
        items={bindingGroups.map(type => ({
          key: type,
          label: type,
          children: <Table<ServiceBinding> className="service-channel-standard-table" rowKey="id" pagination={false} size="middle"
            dataSource={selectedBindings.filter(binding => binding.businessType === type)}
            columns={[
              { title: 'Service', dataIndex: 'service' },
              { title: 'Ability', dataIndex: 'ability' },
              { title: 'Operations', render: (_, binding) => <Button type="link" onClick={() => openSupport(binding)}>
                {supportKind(binding.businessType, binding.ability) === 'asset' ? 'Asset Route' : 'Institution'}
              </Button> },
            ]} />,
        }))}
      />}
    <Modal title="Add Service" open={serviceOpen} forceRender onCancel={()=>setServiceOpen(false)} onOk={()=>serviceForm.submit()}><Form form={serviceForm} layout="vertical" onFinish={v=>{try{addBinding(selected,v.businessType,v.service,v.ability);setServiceOpen(false);}catch(e){messageApi.error((e as Error).message);}}}><Form.Item name="businessType" label="Business Type" rules={[{required:true}]}><Select options={options(businessTypeScopes.map(item=>item.bt))} onChange={()=>serviceForm.setFieldsValue({service:undefined,ability:undefined})}/></Form.Item><Form.Item name="service" label="Service" rules={[{required:true}]} extra={bt && !availableServices.length ? "No Service is mapped to a Capability supported by this Channel in the selected environment." : "Only one Ability can be configured for each Service within a Service Channel."}><Select disabled={!bt} notFoundContent="No mapped Service" options={availableServices.map(s=>({value:s.name,label:s.name,disabled:hasService(s.name)}))} onChange={()=>serviceForm.setFieldValue('ability',undefined)}/></Form.Item><Form.Item name="ability" label="Ability" rules={[{required:true}]}><Select disabled={!service} notFoundContent="No supported Ability" options={options(availableAbilities)}/></Form.Item></Form></Modal>
    </>}
    <Modal
      title={support?.kind === 'asset' ? 'Asset Routes' : 'Institutions'}
      className="service-channel-support-modal"
      width={1240}
      open={Boolean(support)}
      onCancel={()=>setSupport(undefined)}
      footer={<div className="service-channel-support-footer">
        <span>{selectedIds.length} selected</span>
        <Space>
          <Button onClick={()=>setSupport(undefined)}>Close</Button>
          {supportTab==='available'
            ? <Button type="primary" icon={<PlusOutlined />} disabled={!selectedIds.length} onClick={addSelected}>Add Selected</Button>
            : <Button type="primary" danger icon={<DeleteOutlined />} disabled={!selectedIds.length} onClick={deleteSelected}>Delete Selected</Button>}
        </Space>
      </div>}
    >
      <div className="service-channel-support-context">
        <span className="flow-groups-channel">Service Channel: {selected?.code}</span>
        <span className="flow-groups-channel">Business Type: {support?.binding.businessType}</span>
        <span className="flow-groups-channel">Service: {support?.binding.service}</span>
        <span className="flow-groups-channel">Ability: {support?.binding.ability}</span>
      </div>
      <Space className="service-channel-support-filter">
        <span>Country</span>
        <Select value={country} style={{width:160}} disabled={!supportCountries.length} placeholder="No Country" options={options(supportCountries)} onChange={value=>{setCountry(value);setPicked([]);}}/>
      </Space>
      <Tabs activeKey={supportTab} onChange={key=>{setSupportTab(key as 'supported'|'available');setPicked([]);}} items={[
        {key:'supported',label:`Supported (${existing.length})`},
        {key:'available',label:`Available (${available.length})`},
      ]}/>

      <Table key={JSON.stringify([support?.binding.id, country, supportTab])} className="service-channel-standard-table" size="middle" rowKey="id" dataSource={supportRows} scroll={{x:support?.kind==='asset'?1200:750}} pagination={{pageSize:10,showTotal:total=>`Total ${total} items`}}
        rowSelection={{
          preserveSelectedRowKeys: true,
          selectedRowKeys: selectedIds,
          getCheckboxProps: row => ({ disabled: !selectable.has(row.id) }),
          onChange: keys => setPicked(keys.map(String).filter(id => selectable.has(id))),
        }}
        columns={[
          ...(support?.kind==='asset'?[{title:'Source Currency',dataIndex:'sourceCurrency'},{title:'Source Chain',dataIndex:'sourceChain'},{title:'Target Currency',dataIndex:'targetCurrency'},{title:'Target Chain',dataIndex:'targetChain'},{title:'Decimal',dataIndex:'decimal'},{title:'Min Amount',dataIndex:'minSourceAmount'},{title:'Max Amount',dataIndex:'maxSourceAmount'}]:[{title:'Institution Name',dataIndex:'institutionName'}]),
          {title:'Institution Code',dataIndex:'institutionCode'},
          ...(supportedTab ? [{
            title: 'Route Status', dataIndex: 'routeEnabled', width: 135,
            render: (enabled: boolean) => <Tag color={enabled ? 'green' : 'default'}>{enabled ? 'ON' : 'OFF'}</Tag>,
          }] : []),
        ]}/>
    </Modal>
  </div>;
}
