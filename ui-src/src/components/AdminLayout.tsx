import React, { useState } from 'react';
import {
  Badge,
  Breadcrumb,
  Button,
  Divider,
  Dropdown,
  Flex,
  Layout,
  Menu,
  Space,
  Tooltip,
  Typography,
  message,
  theme,
} from 'antd';
import type { MenuProps } from 'antd';
import {
  ApiOutlined,
  BellOutlined,
  BugOutlined,
  CheckSquareOutlined,
  DashboardOutlined,
  DesktopOutlined,
  FileTextOutlined,
  GithubOutlined,
  HistoryOutlined,
  HomeOutlined,
  MoonOutlined,
  ProjectOutlined,
  ReloadOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { openExternalUrl } from '../bridge/dbx';
import { useWorkbench, type ThemeMode } from '../context/WorkbenchContext';
import { SPACE } from '../theme/theme';
import { MessageBellPopover } from './MessageBellPopover';
import { UserProfilePopover } from './UserProfilePopover';

const { Header, Sider, Content } = Layout;

export const AdminLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { token } = theme.useToken();
  const {
    t,
    locale,
    connectionName,
    status,
    unreadMessageCount,
    isDark,
    hostAppearance,
    themeMode,
    setThemeMode,
    triggerRefresh,
  } = useWorkbench();

  const themeMenuItems: MenuProps['items'] = [
    {
      key: 'auto',
      icon: <DesktopOutlined />,
      label:
        locale === 'en'
          ? `Follow DBX (${hostAppearance === 'dark' ? 'Dark' : 'Light'})${themeMode === 'auto' ? ' ✓' : ''}`
          : `跟随 DBX（${hostAppearance === 'dark' ? '深色' : '浅色'}）${themeMode === 'auto' ? ' ✓' : ''}`,
    },
    {
      key: 'light',
      icon: <SunOutlined />,
      label: `${locale === 'en' ? 'Light mode' : '浅色模式'}${themeMode === 'light' ? ' ✓' : ''}`,
    },
    {
      key: 'dark',
      icon: <MoonOutlined />,
      label: `${locale === 'en' ? 'Dark mode' : '深色模式'}${themeMode === 'dark' ? ' ✓' : ''}`,
    },
  ];

  const pluginVersion = __PLUGIN_VERSION__;
  const pluginSource = __PLUGIN_SOURCE__;
  const repoLabel = pluginSource.replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '') || pluginSource;

  const handleOpenSource = async () => {
    const result = await openExternalUrl(pluginSource);
    if (result === 'copied') {
      message.success(locale === 'en' ? `Copied: ${pluginSource}` : `已复制开源地址：${pluginSource}`);
    } else if (result === 'failed') {
      message.info(pluginSource);
    }
  };

  const routeMeta: Record<string, { group: string; title: string }> = {
    '/': { group: t.groupOverview, title: t.navMy },
    '/dynamics': { group: t.groupOverview, title: t.navDynamics },
    '/messages': { group: t.groupOverview, title: t.navMessages },
    '/stories': { group: t.groupWorkflow, title: t.navStories },
    '/projects': { group: t.groupWorkflow, title: t.navProjects },
    '/tasks': { group: t.groupWorkflow, title: t.navTasks },
    '/bugs': { group: t.groupWorkflow, title: t.navBugs },
    '/mcp': { group: t.groupSystem, title: t.navMcp },
  };

  const menuItems: MenuProps['items'] = [
    {
      type: 'group',
      label: t.groupOverview,
      children: [
        { key: '/', icon: <DashboardOutlined />, label: t.navMy },
        { key: '/dynamics', icon: <HistoryOutlined />, label: t.navDynamics },
        {
          key: '/messages',
          icon: <BellOutlined />,
          label: !collapsed && unreadMessageCount > 0 ? (
            <Flex align="center" justify="space-between" gap={8}>
              <span>{t.navMessages}</span>
              <Badge count={unreadMessageCount} overflowCount={99} size="small" />
            </Flex>
          ) : (
            t.navMessages
          ),
        },
      ],
    },
    {
      type: 'group',
      label: t.groupWorkflow,
      children: [
        { key: '/stories', icon: <FileTextOutlined />, label: t.navStories },
        { key: '/projects', icon: <ProjectOutlined />, label: t.navProjects },
        { key: '/tasks', icon: <CheckSquareOutlined />, label: t.navTasks },
        { key: '/bugs', icon: <BugOutlined />, label: t.navBugs },
      ],
    },
    {
      type: 'group',
      label: t.groupSystem,
      children: [{ key: '/mcp', icon: <ApiOutlined />, label: t.navMcp }],
    },
  ];

  const handleRefresh = () => {
    setSpinning(true);
    triggerRefresh();
    window.setTimeout(() => setSpinning(false), 450);
  };

  const selectedRoute = location.pathname === '/' ? '/' : `/${location.pathname.split('/')[1]}`;
  const currentMeta = routeMeta[selectedRoute] || { group: t.appName, title: t.navMy };
  const channelBadgeStatus = status?.restApiAvailable && status?.pageApiAvailable
    ? 'success'
    : status?.restApiAvailable || status?.pageApiAvailable
      ? 'warning'
      : 'error';

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        width={216}
        theme={isDark ? 'dark' : 'light'}
        style={{
          background: 'var(--zt-bg-sidebar, var(--zt-bg-surface))',
          borderRight: `1px solid ${token.colorBorderSecondary}`,
          position: 'sticky',
          top: 0,
          height: '100vh',
          overflow: 'hidden',
          zIndex: 25,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 48px)' }}>
          <Flex
            align="center"
            justify={collapsed ? 'center' : 'flex-start'}
            gap={SPACE.xs}
            onClick={() => navigate('/')}
            style={{
              height: 54,
              flexShrink: 0,
              padding: collapsed ? '0 12px' : '0 18px',
              borderBottom: `1px solid ${token.colorBorderSecondary}`,
              cursor: 'pointer',
            }}
          >
            <svg viewBox="0 0 64 64" width="28" height="28" aria-label="ZenTao" style={{ flexShrink: 0 }}>
              <defs>
                <linearGradient id="zt-logo" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#1677ff" />
                  <stop offset="100%" stopColor="#0ea5e9" />
                </linearGradient>
              </defs>
              <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#zt-logo)" />
              <rect x="14" y="15" width="36" height="8" rx="4" fill="#ffffff" />
              <rect x="14" y="28" width="16" height="21" rx="4" fill="#ffffff" fillOpacity="0.88" />
              <rect x="34" y="28" width="16" height="10" rx="4" fill="#bae6fd" />
              <path d="M36 45.5l4 3.5 8-8" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
            {!collapsed && (
              <div style={{ lineHeight: 1.2, overflow: 'hidden' }}>
                <Typography.Text strong style={{ display: 'block', fontSize: 13 }}>
                  {t.appName}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  {t.appSubtitle}
                </Typography.Text>
              </div>
            )}
          </Flex>
          <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
            <Menu
              theme={isDark ? 'dark' : 'light'}
              mode="inline"
              selectedKeys={[selectedRoute]}
              items={menuItems}
              onClick={({ key }) => navigate(key)}
              style={{ borderRight: 0, marginTop: SPACE.xs, background: 'transparent' }}
            />
          </div>
          <div
            style={{
              flexShrink: 0,
              borderTop: '1px solid var(--zt-border-subtle)',
              padding: collapsed ? '10px 6px' : '10px 16px',
            }}
          >
            <Tooltip
              placement={collapsed ? 'right' : 'top'}
              title={`v${pluginVersion} · ${pluginSource}`}
            >
              {collapsed ? (
                <button
                  type="button"
                  onClick={() => void handleOpenSource()}
                  aria-label={pluginSource}
                  style={{
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 2,
                    color: 'var(--zt-text-tertiary)',
                    fontSize: 10,
                    lineHeight: 1.2,
                  }}
                >
                  <GithubOutlined style={{ fontSize: 14, color: 'var(--zt-text-secondary)' }} />
                  <span className="tabular-nums">{`v${pluginVersion}`}</span>
                </button>
              ) : (
                <Flex vertical gap={3}>
                  <Flex align="center" justify="space-between">
                    <Typography.Text
                      className="tabular-nums"
                      style={{ fontSize: 11, color: 'var(--zt-text-tertiary)' }}
                    >
                      {`v${pluginVersion}`}
                    </Typography.Text>
                    <Typography.Text style={{ fontSize: 11, color: 'var(--zt-text-tertiary)' }}>
                      Apache-2.0
                    </Typography.Text>
                  </Flex>
                  <button
                    type="button"
                    onClick={() => void handleOpenSource()}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      color: 'var(--zt-text-secondary)',
                      fontSize: 11,
                      lineHeight: 1.3,
                      textAlign: 'left',
                      overflow: 'hidden',
                    }}
                  >
                    <GithubOutlined style={{ flexShrink: 0, fontSize: 12 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {repoLabel}
                    </span>
                  </button>
                </Flex>
              )}
            </Tooltip>
          </div>
        </div>
      </Sider>

      <Layout style={{ background: token.colorBgLayout, minWidth: 0 }}>
        <Header
          style={{
            height: 54,
            lineHeight: 'normal',
            padding: '0 24px',
            background: 'var(--zt-header-bg)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
            position: 'sticky',
            top: 0,
            zIndex: 20,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <Flex align="center" justify="space-between" gap={SPACE.sm} style={{ width: '100%' }}>
            <Flex align="center" gap={SPACE.xs} style={{ minWidth: 0, flex: 1 }}>
              <Breadcrumb
                style={{ fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0 }}
                items={[
                  { title: <a onClick={() => navigate('/')}><HomeOutlined /></a> },
                  { title: currentMeta.group },
                  { title: currentMeta.title },
                ]}
              />
              <Divider type="vertical" style={{ margin: 0, flexShrink: 0 }} />
              <span
                className="mono-text"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 10px',
                  borderRadius: 6,
                  background: 'var(--zt-bg-subcard)',
                  border: '1px solid var(--zt-border-subtle)',
                  fontSize: 12,
                  color: 'var(--zt-text-secondary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  minWidth: 0,
                }}
              >
                <Badge status={channelBadgeStatus} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {connectionName}
                </span>
              </span>
            </Flex>

            <Space size={SPACE.xs} style={{ flexShrink: 0 }}>
              <Dropdown
                trigger={['click']}
                placement="bottomRight"
                menu={{
                  items: themeMenuItems,
                  selectedKeys: [themeMode],
                  onClick: ({ key }) => setThemeMode(key as ThemeMode),
                }}
              >
                <Tooltip
                  title={
                    themeMode === 'auto'
                      ? (locale === 'en' ? 'Theme: Follow DBX' : '主题：跟随 DBX')
                      : themeMode === 'dark'
                        ? (locale === 'en' ? 'Theme: Dark' : '主题：深色')
                        : (locale === 'en' ? 'Theme: Light' : '主题：浅色')
                  }
                >
                  <Button
                    icon={isDark ? <MoonOutlined /> : <SunOutlined />}
                    aria-label={locale === 'en' ? 'Switch theme' : '切换主题'}
                  />
                </Tooltip>
              </Dropdown>
              <Tooltip title={t.refresh}>
                <Button icon={<ReloadOutlined spin={spinning} />} onClick={handleRefresh}>
                  {t.refresh}
                </Button>
              </Tooltip>
              <MessageBellPopover />
              <UserProfilePopover />
            </Space>
          </Flex>
        </Header>

        <Content className="zt-content-canvas" style={{ padding: '20px 24px 28px' }}>
          <div style={{ maxWidth: 1440, margin: '0 auto' }}>
            <Outlet />
          </div>
        </Content>
      </Layout>
    </Layout>
  );
};
