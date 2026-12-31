import React from 'react';
import { Alert, Badge, Button, Card, Empty, Flex, Spin, Typography, theme } from 'antd';
import { ApiOutlined, LoadingOutlined, ReloadOutlined, RightOutlined } from '@ant-design/icons';
import { useWorkbench } from '../context/WorkbenchContext';

export const ConnectionPickerView: React.FC = () => {
  const { token } = theme.useToken();
  const {
    locale,
    availableConnections,
    connectionsLoading,
    connectingConnectionId,
    connectError,
    refreshConnections,
    selectConnection,
  } = useWorkbench();

  const isEn = locale === 'en';
  const connectingTarget = availableConnections.find((c) => c.id === connectingConnectionId);

  if (connectingConnectionId) {
    return (
      <Card
        style={{
          maxWidth: 640,
          margin: '48px auto',
          background: 'var(--zt-bg-card, var(--zt-bg-surface))',
          borderColor: token.colorBorderSecondary,
        }}
      >
        <Flex vertical align="center" gap={16} style={{ padding: '28px 16px' }}>
          <Spin indicator={<LoadingOutlined style={{ fontSize: 28 }} spin />} />
          <div style={{ textAlign: 'center' }}>
            <Typography.Title level={5} style={{ margin: 0 }}>
              {isEn
                ? `Connecting to ${connectingTarget?.name || 'ZenTao'}...`
                : `正在连接 ${connectingTarget?.name || '禅道（ZenTao）'}...`}
            </Typography.Title>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              {isEn
                ? 'Restoring session via DBX connection manager.'
                : '正在通过 DBX 连接管理器恢复会话，请稍候。'}
            </Typography.Text>
          </div>
        </Flex>
      </Card>
    );
  }

  if (connectionsLoading && availableConnections.length === 0) {
    return (
      <Card
        style={{
          maxWidth: 640,
          margin: '48px auto',
          background: 'var(--zt-bg-card, var(--zt-bg-surface))',
          borderColor: token.colorBorderSecondary,
        }}
      >
        <Flex vertical align="center" gap={14} style={{ padding: '28px 16px' }}>
          <Spin />
          <Typography.Text type="secondary">
            {isEn ? 'Loading ZenTao connections...' : '正在读取禅道连接列表...'}
          </Typography.Text>
        </Flex>
      </Card>
    );
  }

  if (availableConnections.length === 0) {
    return (
      <Card
        style={{
          maxWidth: 640,
          margin: '48px auto',
          background: 'var(--zt-bg-card, var(--zt-bg-surface))',
          borderColor: token.colorBorderSecondary,
        }}
      >
        <Empty
          image={<ApiOutlined style={{ fontSize: 42, color: token.colorTextQuaternary }} />}
          description={
            <Flex vertical gap={6} align="center">
              <Typography.Text strong style={{ fontSize: 15 }}>
                {isEn ? 'No ZenTao Connection Yet' : '尚未配置禅道（ZenTao）连接'}
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 13, maxWidth: 440, textAlign: 'center' }}>
                {isEn
                  ? 'Add a ZenTao connection from the DBX connection manager on the left, then click re-check below.'
                  : '请先在 DBX 左侧新建并保存一个禅道（ZenTao）连接，完成后点击下方按钮重新检测。'}
              </Typography.Text>
            </Flex>
          }
        >
          <Button
            type="primary"
            icon={<ReloadOutlined spin={connectionsLoading} />}
            onClick={() => void refreshConnections()}
          >
            {isEn ? 'Re-check connections' : '重新检测连接'}
          </Button>
        </Empty>
      </Card>
    );
  }

  return (
    <Card
      style={{
        maxWidth: 720,
        margin: '36px auto',
        background: 'var(--zt-bg-card, var(--zt-bg-surface))',
        borderColor: token.colorBorderSecondary,
      }}
      title={
        <Flex align="center" justify="space-between" gap={12}>
          <Typography.Text strong style={{ fontSize: 15 }}>
            {isEn ? 'Select a ZenTao Connection' : '选择一个禅道（ZenTao）连接'}
          </Typography.Text>
          <Button
            size="small"
            icon={<ReloadOutlined spin={connectionsLoading} />}
            onClick={() => void refreshConnections()}
          >
            {isEn ? 'Refresh' : '刷新列表'}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap={12}>
        {connectError && (
          <Alert
            type="error"
            showIcon
            message={isEn ? 'Failed to connect' : '连接失败'}
            description={connectError}
          />
        )}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {isEn
            ? 'Choose an instance to open in this workbench. Your last choice will be remembered.'
            : '选择要进入的实例；下次从快捷入口打开时将优先恢复上次连接。'}
        </Typography.Text>
        <Flex vertical gap={8}>
          {availableConnections.map((conn) => (
            <Flex
              key={conn.id}
              align="center"
              justify="space-between"
              gap={12}
              style={{
                padding: '12px 14px',
                borderRadius: 8,
                border: `1px solid ${token.colorBorderSecondary}`,
                background: 'var(--zt-bg-subcard)',
              }}
            >
              <Flex align="center" gap={10} style={{ minWidth: 0 }}>
                <Badge status={conn.connected ? 'success' : 'default'} />
                <div style={{ minWidth: 0 }}>
                  <Typography.Text strong style={{ display: 'block', fontSize: 14 }} ellipsis>
                    {conn.name}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {conn.connected
                      ? (isEn ? 'Online' : '已连接')
                      : (isEn ? 'Offline — click to reconnect' : '未连接，点击后自动重连')}
                  </Typography.Text>
                </div>
              </Flex>
              <Button
                type={conn.connected ? 'primary' : 'default'}
                icon={<RightOutlined />}
                iconPosition="end"
                onClick={() => void selectConnection(conn.id, { name: conn.name })}
              >
                {conn.connected
                  ? (isEn ? 'Open' : '进入')
                  : (isEn ? 'Connect & Open' : '连接并进入')}
              </Button>
            </Flex>
          ))}
        </Flex>
      </Flex>
    </Card>
  );
};
