import React, { useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  Divider,
  Popover,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ApiOutlined,
  BellOutlined,
  DashboardOutlined,
  HistoryOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useWorkbench } from '../context/WorkbenchContext';
import { formatUserRole } from '../utils/zentaoEnums';

const AVATAR_GRADIENT = 'linear-gradient(135deg, #1677ff 0%, #0ea5e9 100%)';

function getAvatarText(realname?: string, account?: string): string {
  const source = (realname || account || 'U').trim();
  if (!source) return 'U';
  if (/[\u4e00-\u9fff]/.test(source)) {
    return source.length >= 3 ? source.slice(-2) : source;
  }
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const UserProfilePopover: React.FC = () => {
  const navigate = useNavigate();
  const { locale, t, connectionName, status, unreadMessageCount, relogin } = useWorkbench();
  const [open, setOpen] = useState(false);
  const [reloading, setReloading] = useState(false);

  const isEn = locale === 'en';
  const profile = status?.profile;
  const displayName = profile?.realname || profile?.account || connectionName || (isEn ? 'User' : '用户');
  const avatarText = getAvatarText(profile?.realname, profile?.account || connectionName);

  const channelStatus: 'success' | 'warning' | 'error' =
    status?.restApiAvailable && status?.pageApiAvailable
      ? 'success'
      : status?.restApiAvailable || status?.pageApiAvailable
        ? 'warning'
        : 'error';

  const channelLabel =
    status?.restApiAvailable && status?.pageApiAvailable
      ? (isEn ? 'Dual-API Connected' : '双通道正常')
      : status?.restApiAvailable
        ? (isEn ? 'REST v1 Only' : '仅 REST v1')
        : status?.pageApiAvailable
          ? (isEn ? 'Built-in JSON' : '内置 JSON')
          : (isEn ? 'Disconnected' : '未连接');

  const handleRelogin = async () => {
    setReloading(true);
    try {
      await relogin();
      message.success(isEn ? 'Session refreshed' : '双通道会话已刷新');
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setReloading(false);
    }
  };

  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };

  const content = (
    <div style={{ width: 296, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Profile header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Avatar
          size={42}
          style={{
            background: AVATAR_GRADIENT,
            color: '#fff',
            fontSize: 15,
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          {avatarText}
        </Avatar>
        <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Typography.Text strong style={{ fontSize: 14, lineHeight: 1.3 }}>
              {displayName}
            </Typography.Text>
            {profile?.role && (
              <Tag color="blue" style={{ margin: 0, fontSize: 11, lineHeight: '18px' }}>
                {formatUserRole(profile.role, locale)}
              </Tag>
            )}
            {profile?.admin && (
              <Tag color="gold" style={{ margin: 0, fontSize: 11, lineHeight: '18px' }}>
                {isEn ? 'Admin' : '管理员'}
              </Tag>
            )}
          </div>
          {profile?.account && (
            <Typography.Text type="secondary" className="mono-text" style={{ fontSize: 12 }}>
              @{profile.account}
            </Typography.Text>
          )}
        </div>
      </div>

      {/* Connection & account metadata */}
      <div
        style={{
          background: 'var(--zt-bg-subcard)',
          border: '1px solid var(--zt-border-subtle)',
          borderRadius: 8,
          padding: '8px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
          fontSize: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
            {isEn ? 'Channel' : '连接通道'}
          </Typography.Text>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <Badge status={channelStatus} />
            <span style={{ color: 'var(--zt-text-primary)', whiteSpace: 'nowrap' }}>{channelLabel}</span>
          </span>
        </div>

        {status?.baseUrl && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
              {isEn ? 'Server' : '禅道地址'}
            </Typography.Text>
            <Typography.Text
              className="mono-text"
              ellipsis={{ tooltip: status.baseUrl }}
              style={{ fontSize: 11.5, color: 'var(--zt-text-secondary)', maxWidth: 196 }}
            >
              {status.baseUrl}
            </Typography.Text>
          </div>
        )}

        {profile && profile.id > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
              {isEn ? 'User ID' : '用户 ID'}
            </Typography.Text>
            <Typography.Text className="mono-text tabular-nums" style={{ fontSize: 12 }}>
              #{profile.id}
            </Typography.Text>
          </div>
        )}

        {profile?.email && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
              {isEn ? 'Email' : '邮箱'}
            </Typography.Text>
            <Typography.Text
              ellipsis={{ tooltip: profile.email }}
              style={{ fontSize: 12, color: 'var(--zt-text-secondary)', maxWidth: 196 }}
            >
              {profile.email}
            </Typography.Text>
          </div>
        )}
      </div>

      {/* Quick navigation */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Button
          type="text"
          icon={<DashboardOutlined />}
          onClick={() => go('/')}
          style={{ justifyContent: 'flex-start', paddingInline: 8 }}
        >
          {t.navMy}
        </Button>
        <Button
          type="text"
          icon={<HistoryOutlined />}
          onClick={() => go('/dynamics')}
          style={{ justifyContent: 'flex-start', paddingInline: 8 }}
        >
          {t.navDynamics}
        </Button>
        <Button
          type="text"
          icon={<BellOutlined />}
          onClick={() => go('/messages')}
          style={{ justifyContent: 'space-between', paddingInline: 8, display: 'flex', alignItems: 'center' }}
        >
          <span style={{ flex: 1, textAlign: 'left' }}>{t.navMessages}</span>
          {unreadMessageCount > 0 && (
            <Badge count={unreadMessageCount} overflowCount={99} size="small" />
          )}
        </Button>
        <Button
          type="text"
          icon={<ApiOutlined />}
          onClick={() => go('/mcp')}
          style={{ justifyContent: 'flex-start', paddingInline: 8 }}
        >
          {t.navMcp}
        </Button>
      </div>

      <Divider style={{ margin: '2px 0' }} />

      <Button
        block
        icon={<ReloadOutlined spin={reloading} />}
        loading={reloading}
        onClick={() => void handleRelogin()}
      >
        {isEn ? 'Re-login / Refresh Session' : '重新登录 / 刷新会话'}
      </Button>
    </div>
  );

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottomRight"
      arrow={false}
      content={content}
      overlayInnerStyle={{ padding: 14, borderRadius: 10 }}
    >
      <button
        type="button"
        className="zt-user-trigger"
        aria-label={isEn ? 'User profile' : '当前用户信息'}
      >
        <Avatar
          size={28}
          style={{
            background: AVATAR_GRADIENT,
            color: '#fff',
            fontSize: 11,
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          {avatarText}
        </Avatar>
        <span
          style={{
            maxWidth: 96,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: 12.5,
            fontWeight: 500,
            color: 'var(--zt-text-primary)',
          }}
        >
          {displayName}
        </span>
      </button>
    </Popover>
  );
};
