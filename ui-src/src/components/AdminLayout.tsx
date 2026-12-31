import React, { useMemo, useState } from 'react';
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
  CheckOutlined,
  CheckSquareOutlined,
  DashboardOutlined,
  DesktopOutlined,
  DownOutlined,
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
import { ConnectionPickerView } from './ConnectionPickerView';
import { MessageBellPopover } from './MessageBellPopover';
import { PinnedSidebarSection } from './PinnedSidebarSection';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import { TaskEditModal } from './TaskEditModal';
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
    connectionId,
    connectionName,
    availableConnections,
    connectionsLoading,
    connectingConnectionId,
    refreshConnections,
    selectConnection,
    status,
    users,
    unreadMessageCount,
    isDark,
    hostAppearance,
    themeMode,
    setThemeMode,
    triggerRefresh,
    pinnedItems,
    setPendingExecutionNav,
    globalTaskDetailId,
    closeGlobalTaskDetail,
    globalTaskEditId,
    closeGlobalTaskEdit,
  } = useWorkbench();

  const globalAssigneeOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (status?.profile?.account) {
      map.set(status.profile.account, status.profile.realname || status.profile.account);
    }
    for (const u of users) {
      if (u.account) map.set(u.account, u.realname || u.account);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([account, name]) => ({
        value: account,
        label: name && name !== account ? `${name} (${account})` : account,
      }));
  }, [status?.profile, users]);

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
  const channelBadgeStatus = !connectionId
    ? (connectingConnectionId ? 'processing' : 'default')
    : status?.restApiAvailable && status?.pageApiAvailable
      ? 'success'
      : status?.restApiAvailable || status?.pageApiAvailable
        ? 'warning'
        : 'error';
  const pillLabel = connectionId
    ? connectionName
    : connectingConnectionId
      ? (locale === 'en' ? 'Connecting...' : '正在连接...')
      : (locale === 'en' ? 'Select Connection' : '选择连接');
  const canSwitchConnection = availableConnections.length > 0 || Boolean(connectingConnectionId);
  const connectionMenuItems: MenuProps['items'] = [
    ...availableConnections.map((conn) => ({
      key: conn.id,
      disabled: Boolean(connectingConnectionId),
      icon: <Badge status={conn.connected ? 'success' : 'default'} />,
      label: (
        <Flex align="center" justify="space-between" gap={12} style={{ minWidth: 168 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {conn.name}
          </span>
          {conn.id === connectionId && (
            <CheckOutlined style={{ fontSize: 11, color: token.colorPrimary }} />
          )}
        </Flex>
      ),
    })),
    ...(availableConnections.length > 0 ? [{ type: 'divider' as const }] : []),
    {
      key: '__refresh__',
      icon: <ReloadOutlined spin={connectionsLoading} />,
      label: locale === 'en' ? 'Refresh connections' : '刷新连接列表',
    },
  ];
  const connectionPill = (
    <span
      className="mono-text"
      role={canSwitchConnection ? 'button' : undefined}
      tabIndex={canSwitchConnection ? 0 : undefined}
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
        cursor: canSwitchConnection ? 'pointer' : 'default',
      }}
    >
      <Badge status={channelBadgeStatus} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {pillLabel}
      </span>
      {canSwitchConnection && (
        <DownOutlined style={{ fontSize: 9, opacity: 0.65, flexShrink: 0 }} />
      )}
    </span>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        width={232}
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
            <svg viewBox="0 0 64 64" width="28" height="28" fill="none" aria-label="ZenTao" data-brand-style="sav7ng-ceramic-halo" style={{ flexShrink: 0 }}>
              <defs>
                <linearGradient id="zt-nav-halo" x1="2.6" y1="2.6" x2="61.4" y2="61.4" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.95" />
                  <stop offset="50%" stopColor="#2563eb" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity="0.82" />
                </linearGradient>
                <linearGradient id="zt-nav-ceramic" x1="5.6" y1="5.6" x2="58.4" y2="58.4" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="58%" stopColor="#f8fafc" />
                  <stop offset="100%" stopColor="#eef2f6" />
                </linearGradient>
                <radialGradient id="zt-nav-wash" cx="49" cy="13" r="38" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="zt-nav-sheen" cx="14" cy="51" r="30" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.09" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="zt-nav-accent" x1="15" y1="15" x2="49" y2="49" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#2563eb" />
                  <stop offset="100%" stopColor="#0284c7" />
                </linearGradient>
                <clipPath id="zt-nav-clip">
                  <rect x="5.6" y="5.6" width="52.8" height="52.8" rx="13.4" />
                </clipPath>
              </defs>
              <rect x="2.6" y="2.6" width="58.8" height="58.8" rx="16.4" fill="none" stroke="url(#zt-nav-halo)" strokeWidth="1.4" />
              <g clipPath="url(#zt-nav-clip)">
                <rect x="5.6" y="5.6" width="52.8" height="52.8" rx="13.4" fill="url(#zt-nav-ceramic)" />
                <rect x="5.6" y="5.6" width="52.8" height="52.8" fill="url(#zt-nav-wash)" />
                <rect x="5.6" y="5.6" width="52.8" height="52.8" fill="url(#zt-nav-sheen)" />
              </g>
              <rect x="6.1" y="6.1" width="51.8" height="51.8" rx="12.9" fill="none" stroke="#cbd5e1" strokeOpacity="0.72" strokeWidth="1" />
              <rect x="7" y="7" width="50" height="50" rx="12" fill="none" stroke="#ffffff" strokeOpacity="0.92" strokeWidth="0.9" />
              <g transform="translate(32 32) scale(0.94) translate(-32 -32)">
                <rect x="15" y="26.5" width="14.5" height="22" rx="3.75" fill="#38bdf8" fillOpacity="0.32" />
                <rect x="15" y="15.5" width="34" height="7.5" rx="3.75" fill="url(#zt-nav-accent)" />
                <rect x="33" y="26.5" width="16" height="10" rx="3.75" fill="url(#zt-nav-accent)" />
                <path d="M35.2 43.2l3.2 3.1 7.2-7.4" stroke="url(#zt-nav-accent)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </g>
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
            {pinnedItems.length > 0 && (
              <div
                style={{
                  marginTop: 8,
                  borderTop: '1px solid var(--zt-border-subtle)',
                }}
              >
                <PinnedSidebarSection collapsed={collapsed} onExpandSidebar={() => setCollapsed(false)} />
              </div>
            )}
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
              {canSwitchConnection ? (
                <Dropdown
                  trigger={['click']}
                  placement="bottomLeft"
                  menu={{
                    items: connectionMenuItems,
                    selectedKeys: connectionId ? [connectionId] : [],
                    onClick: ({ key }) => {
                      if (key === '__refresh__') {
                        void refreshConnections();
                        return;
                      }
                      void selectConnection(String(key));
                    },
                  }}
                >
                  {connectionPill}
                </Dropdown>
              ) : (
                connectionPill
              )}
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
              {connectionId && <MessageBellPopover />}
              {connectionId && <UserProfilePopover />}
            </Space>
          </Flex>
        </Header>

        <Content className="zt-content-canvas" style={{ padding: '20px 24px 28px' }}>
          <div style={{ maxWidth: 1440, margin: '0 auto' }}>
            {!connectionId ? <ConnectionPickerView /> : <Outlet key={connectionId} />}
          </div>
        </Content>
      </Layout>

      <TaskDetailDrawer
        taskId={globalTaskDetailId}
        assigneeOptions={globalAssigneeOptions}
        onClose={closeGlobalTaskDetail}
        onChanged={triggerRefresh}
        onOpenInTasks={(task) => {
          if (task.execution) {
            setPendingExecutionNav({
              projectId: task.project || 0,
              executionId: task.execution,
              taskId: task.id,
            });
          }
          closeGlobalTaskDetail();
          navigate('/tasks');
        }}
      />

      <TaskEditModal
        taskId={globalTaskEditId}
        assigneeOptions={globalAssigneeOptions}
        onClose={closeGlobalTaskEdit}
        onSaved={() => triggerRefresh()}
      />
    </Layout>
  );
};
