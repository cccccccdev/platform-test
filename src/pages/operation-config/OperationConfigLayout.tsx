import { routingEnvironmentsFor } from './routingEnvironments';
import { currentUser } from '../../mock/currentUser';
import { DownOutlined } from '@ant-design/icons';
import { Button, Empty, Layout, Menu, Select } from 'antd';
import { useState } from 'react';
import { useRoutingCloudStore, type RoutingScope, type RoutingEnvironment } from '../basic-info/routingCloudStore';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnnouncementChrome } from '../../components/AnnouncementOverlays';
import { Brand, UserProfile } from '../../components/PlatformChrome';
import './operation-config.css';

const { Sider, Header, Content } = Layout;

const menuItems = [
  { key: '/operation-config/business-type-service-channel', label: 'Service Channel' },
  { key: '/operation-config/service-channel-asset-route', label: 'Service Channel Asset Route' },
  { key: '/operation-config/service-channel-institution', label: 'Service Channel Institution' },
  { key: '/operation-config/pos-channel-acquirer', label: 'POS Channel Acquirer' },
  { key: '/operation-config/pos-service-channel-institution', label: 'POS Service Channel Institution' },
  { key: '/operation-config/schedule-trans', label: 'Schedule Trans' },
  { key: '/operation-config/probe-test-list', label: 'ProbeTest List' },
  { key: '/operation-config/route-event', label: 'Route Event' },
  { key: '/operation-config/availability-monitoring', label: 'Availability Monitoring' },
  { key: '/operation-config/monitoring-scenarios', label: 'Monitoring Scenarios' },
];

const scopedMenus = menuItems.filter(item => ![
  '/operation-config/schedule-trans',
  '/operation-config/probe-test-list',
].includes(item.key));

type ScopeSelection = Pick<RoutingScope, 'country' | 'tenant' | 'environment'>;
const storageKey = `operation-config.scope.${currentUser.id}`;

export default function OperationConfigLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const scopeMenu = scopedMenus.find(({ key }) => location.pathname === key || location.pathname.startsWith(key + '/'))?.key;
  const scopedPage = Boolean(scopeMenu);
  const mappings = useRoutingCloudStore(state => state.mappings);
  const environments = routingEnvironmentsFor(currentUser.id);
  const [selected, setSelected] = useState<ScopeSelection>(() => {
    const link = new URLSearchParams(location.search);
    const saved = new URLSearchParams(sessionStorage.getItem(storageKey) ?? '');
    const sources = location.pathname.endsWith('/details') ? [link, saved] : [saved, link];
    for (const params of sources) {
      const match = mappings.find(row => row.country === params.get('country') && row.tenant === params.get('tenant'));
      if (match) {
        const environment = environments.find(env => env === params.get('environment')) ?? 'PROD';
        return { country: match.country, tenant: match.tenant, environment };
      }
    }
    return { country: 'NG', tenant: 'PALMPAY', environment: 'PROD' };
  });
  const [draft, setDraft] = useState<Partial<ScopeSelection>>({});
  const [legacyEnvironment, setLegacyEnvironment] = useState<RoutingEnvironment>('PROD');
  const mapping = mappings.find(row => row.country === selected.country && row.tenant === selected.tenant);
  const applied: RoutingScope | undefined = mapping ? { ...mapping, environment: selected.environment } : undefined;
  const canApply = Boolean(draft.country && draft.tenant && draft.environment
    && environments.includes(draft.environment)
    && mappings.some(row => row.country === draft.country && row.tenant === draft.tenant));
  const selectedMenuKey = scopeMenu ?? location.pathname;

  function applyScope() {
    const { country, tenant, environment } = draft;
    if (!canApply || !country || !tenant || !environment) return;
    const next = { country, tenant, environment };
    setSelected(next);
    sessionStorage.setItem(storageKey, new URLSearchParams(next).toString());
    setDraft({});

    const changed = country !== selected.country || tenant !== selected.tenant || environment !== selected.environment;
    if (changed && scopeMenu && location.pathname !== scopeMenu && !location.pathname.endsWith('/create')) {
      navigate(scopeMenu);
    }
  }

  return (
    <Layout className="operation-config-shell">
      <Sider width={250} className="operation-config-sidebar">
        <button type="button" className="operation-config-brand" onClick={() => navigate('/home')}>
          <Brand />
        </button>
        <div className="operation-config-section-title">
          <span>Operation Config</span>
          <DownOutlined />
        </div>
        <Menu
          className="operation-config-menu"
          theme="dark"
          mode="inline"
          selectedKeys={[selectedMenuKey]}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout className="operation-config-main">
        <Header className="operation-config-header operation-config-header-scoped">
          <div className="operation-config-scope-controls">
            {scopedPage ? <>
              <div className="operation-config-scope-field">
                <label><span className="scope-required">*</span> Country:</label>
                <Select className="operation-config-country" aria-label="Country" placeholder="Select"
                  value={draft.country} onChange={country => setDraft({ country })}
                  options={[...new Set(mappings.map(row => row.country))].map(value => ({ value }))} />
              </div>
              <div className="operation-config-scope-field">
                <label><span className="scope-required">*</span> Tenant:</label>
                <Select aria-label="Tenant" placeholder="Select Tenant" disabled={!draft.country}
                  value={draft.tenant} onChange={tenant => setDraft({ country: draft.country, tenant })}
                  options={mappings.filter(row => row.country === draft.country).map(row => ({ value: row.tenant }))} />
              </div>
              <div className="operation-config-scope-field">
                <label><span className="scope-required">*</span> Env:</label>
                <Select aria-label="Env" placeholder="Select Env" disabled={!draft.tenant}
                  value={draft.environment} options={environments.map(value => ({ value }))}
                  onChange={environment => setDraft({ ...draft, environment })} />
              </div>
              <Button type="primary" disabled={!canApply} onClick={applyScope}>Apply</Button>
            </> : (
              <div className="operation-config-scope-field">
                <label>Env:</label>
                <Select aria-label="Env" value={legacyEnvironment} options={environments.map(value => ({ value }))}
                  onChange={setLegacyEnvironment} />
              </div>
            )}
          </div>
          <div className="operation-config-header-actions">
            <AnnouncementChrome />
            <UserProfile />
          </div>
        </Header>
        <Content className="operation-config-content">
          {scopedPage && !applied ? <Empty description="Select a valid Country and Tenant" /> : (
            <Outlet key={scopedPage && applied ? [applied.country, applied.tenant, applied.environment, applied.cloud].join('/') : undefined}
              context={scopedPage ? applied : undefined} />
          )}
        </Content>
      </Layout>
    </Layout>
  );
}
