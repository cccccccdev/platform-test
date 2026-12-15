import { DownOutlined } from '@ant-design/icons';
import { Layout, Menu } from 'antd';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnnouncementChrome } from '../../components/AnnouncementOverlays';
import { Brand, UserProfile } from '../../components/PlatformChrome';
import './business-integration.css';

const { Sider, Header, Content } = Layout;

const menuItems = [
  { key: '/business-integration/sequential-queue', label: 'After Routed Configuration' },
];

export default function BusinessIntegrationLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const selectedKey = menuItems.some((item) => location.pathname.startsWith(item.key))
    ? location.pathname
    : menuItems[0].key;

  return (
    <Layout className="bi-shell">
      <Sider width={250} className="bi-sidebar">
        <button type="button" className="bi-brand" onClick={() => navigate('/home')}>
          <Brand />
        </button>
        <div className="bi-section-title">
          <span>Business Integration</span>
          <DownOutlined />
        </div>
        <Menu
          className="bi-menu"
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout className="bi-main">
        <Header className="bi-header">
          <div className="bi-header-actions">
            <AnnouncementChrome />
            <UserProfile />
          </div>
        </Header>
        <Content className="bi-content">
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
