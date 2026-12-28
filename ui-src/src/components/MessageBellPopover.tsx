import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Dropdown,
  Empty,
  Modal,
  Popconfirm,
  Popover,
  Space,
  Spin,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { MenuProps } from 'antd';
import {
  ArrowRightOutlined,
  BellOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  ExpandOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { MessageItem, MessageListResult } from '../types/zentao';

type MessageTab = 'unread' | 'all';

const NAVIGABLE_OBJECT_TYPES = new Set(['story', 'task', 'bug', 'todo']);

export const MessageBellPopover: React.FC = () => {
  const navigate = useNavigate();
  const {
    connectionId,
    locale,
    writeMode,
    refreshTick,
    unreadMessageCount,
    refreshUnreadMessages,
  } = useWorkbench();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<MessageTab>('unread');
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<number | 'all' | null>(null);
  const [data, setData] = useState<MessageListResult | null>(null);
  const [error, setError] = useState('');

  const isEn = locale === 'en';

  const loadList = useCallback(async (targetTab: MessageTab) => {
    if (!connectionId) return;
    setLoading(true);
    setError('');
    try {
      const res = await invokeRPC<MessageListResult>('zentao/messages/list', {
        connectionId,
        tab: targetTab,
        limit: 100,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [connectionId]);

  useEffect(() => {
    if (open) {
      void loadList(tab);
    }
  }, [open, tab, refreshTick, loadList]);

  const handleMarkAllRead = async () => {
    if (!connectionId || !writeMode) return;
    setActingId('all');
    try {
      await invokeRPC('zentao/messages/markRead', { connectionId, all: true });
      message.success(isEn ? 'All messages marked as read' : '已全部标为已读');
      await Promise.all([loadList(tab), refreshUnreadMessages()]);
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setActingId(null);
    }
  };

  const handleClearMessages = (scope: 'allread' | 'all') => {
    if (!connectionId || !writeMode) return;
    const isAll = scope === 'all';
    Modal.confirm({
      title: isAll
        ? (isEn ? 'Clear all messages?' : '清空全部消息？')
        : (isEn ? 'Clear all read messages?' : '清空已读消息？'),
      content: isAll
        ? (isEn ? 'All notifications in ZenTao will be permanently deleted.' : '将永久删除禅道中的全部站内消息，此操作不可撤销。')
        : (isEn ? 'All read notifications in ZenTao will be permanently deleted.' : '将永久删除禅道中所有已读消息，此操作不可撤销。'),
      okText: isEn ? 'Confirm' : '确认清空',
      cancelText: isEn ? 'Cancel' : '取消',
      okButtonProps: { danger: true },
      onOk: async () => {
        setActingId('all');
        try {
          await invokeRPC('zentao/messages/delete', { connectionId, scope });
          message.success(
            isAll
              ? (isEn ? 'All messages cleared' : '已清空全部消息')
              : (isEn ? 'Read messages cleared' : '已清空已读消息'),
          );
          await Promise.all([loadList(tab), refreshUnreadMessages()]);
        } catch (err) {
          message.error(err instanceof Error ? err.message : String(err));
        } finally {
          setActingId(null);
        }
      },
    });
  };

  const handleItemAction = async (item: MessageItem) => {
    if (!connectionId || !writeMode) return;
    setActingId(item.id);
    try {
      if (!item.read) {
        await invokeRPC('zentao/messages/markRead', { connectionId, id: item.id });
        message.success(isEn ? 'Marked as read' : '已标为已读');
      } else {
        await invokeRPC('zentao/messages/delete', { connectionId, scope: 'single', id: item.id });
        message.success(isEn ? 'Message deleted' : '消息已删除');
      }
      await Promise.all([loadList(tab), refreshUnreadMessages()]);
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setActingId(null);
    }
  };

  const handleNavigateObject = (item: MessageItem) => {
    const objType = (item.objectType || '').toLowerCase();
    if (objType === 'story') {
      navigate('/stories');
    } else if (objType === 'task') {
      navigate('/tasks');
    } else if (objType === 'bug') {
      navigate('/bugs');
    } else if (objType === 'todo') {
      navigate('/');
    } else {
      return;
    }
    setOpen(false);
  };

  const clearMenuItems: MenuProps['items'] = [
    {
      key: 'allread',
      label: isEn ? 'Clear read messages' : '清空已读消息',
      onClick: () => handleClearMessages('allread'),
    },
    {
      key: 'all',
      danger: true,
      label: isEn ? 'Clear all messages' : '清空全部消息',
      onClick: () => handleClearMessages('all'),
    },
  ];

  const badgeCount = data ? data.unreadCount : unreadMessageCount;
  const groups = data?.groups || [];
  const readOnlyHint = isEn ? 'Enable write mode first' : '请先在右上角解除只读保护';

  const content = (
    <div style={{ width: 400, margin: -12 }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px 0',
          borderBottom: '1px solid var(--zt-border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          {(['unread', 'all'] as const).map((key) => {
            const active = tab === key;
            const label =
              key === 'unread'
                ? isEn
                  ? `Unread (${badgeCount})`
                  : `未读消息(${badgeCount})`
                : isEn
                  ? 'All'
                  : '全部消息';
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                style={{
                  position: 'relative',
                  border: 'none',
                  background: 'transparent',
                  padding: '2px 0 10px',
                  fontSize: 13,
                  fontWeight: active ? 600 : 400,
                  color: active ? 'var(--zt-primary)' : 'var(--zt-text-secondary)',
                  cursor: 'pointer',
                  lineHeight: 1.4,
                  borderBottom: active ? '2px solid var(--zt-primary)' : '2px solid transparent',
                  transition: 'color 150ms ease, border-color 150ms ease',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <Space size={2} style={{ paddingBottom: 8 }}>
          {writeMode ? (
            <Popconfirm
              title={isEn ? 'Mark all messages as read?' : '确认将全部消息标为已读？'}
              okText={isEn ? 'Confirm' : '确认'}
              cancelText={isEn ? 'Cancel' : '取消'}
              onConfirm={() => void handleMarkAllRead()}
            >
              <Tooltip title={isEn ? 'Mark all as read' : '全部标为已读'}>
                <Button
                  type="text"
                  size="small"
                  loading={actingId === 'all'}
                  icon={<CheckOutlined />}
                  disabled={badgeCount === 0}
                />
              </Tooltip>
            </Popconfirm>
          ) : (
            <Tooltip title={readOnlyHint}>
              <Button type="text" size="small" icon={<CheckOutlined />} disabled />
            </Tooltip>
          )}

          {writeMode ? (
            <Dropdown menu={{ items: clearMenuItems }} trigger={['click']} placement="bottomRight">
              <Tooltip title={isEn ? 'Clear messages' : '清空消息'}>
                <Button type="text" size="small" icon={<DeleteOutlined />} />
              </Tooltip>
            </Dropdown>
          ) : (
            <Tooltip title={readOnlyHint}>
              <Button type="text" size="small" icon={<DeleteOutlined />} disabled />
            </Tooltip>
          )}

          <Tooltip title={isEn ? 'Open Message Center' : '打开消息中心'}>
            <Button
              type="text"
              size="small"
              icon={<ExpandOutlined />}
              onClick={() => {
                setOpen(false);
                navigate('/messages');
              }}
            />
          </Tooltip>
        </Space>
      </div>

      {/* Body */}
      <div
        style={{
          maxHeight: 460,
          overflowY: 'auto',
          padding: '10px 14px',
          background: 'var(--zt-bg-canvas)',
        }}
      >
        <Spin spinning={loading}>
          {error ? (
            <Typography.Text type="danger" style={{ display: 'block', padding: '20px 0', textAlign: 'center', fontSize: 12 }}>
              {error}
            </Typography.Text>
          ) : groups.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={tab === 'unread' ? (isEn ? 'No unread messages' : '暂无未读消息') : (isEn ? 'No messages' : '暂无消息')}
              style={{ margin: '28px 0' }}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {groups.map((group) => (
                <div key={group.date} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <Typography.Text
                    className="tabular-nums"
                    style={{ fontSize: 12, fontWeight: 500, color: 'var(--zt-text-secondary)', paddingLeft: 2 }}
                  >
                    {group.date}
                  </Typography.Text>
                  {group.items.map((item) => {
                    const objType = (item.objectType || '').toLowerCase();
                    const canNavigate = NAVIGABLE_OBJECT_TYPES.has(objType);
                    const subjectLabel = item.subject || (isEn ? 'System Notice' : '系统通知');
                    return (
                      <div
                        key={item.id}
                        style={{
                          background: 'var(--zt-bg-surface)',
                          border: '1px solid var(--zt-border-subtle)',
                          borderRadius: 8,
                          padding: '9px 12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            {!item.read && (
                              <span
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: '50%',
                                  background: '#ff4d4f',
                                  flexShrink: 0,
                                }}
                              />
                            )}
                            <Typography.Text style={{ fontSize: 12, color: 'var(--zt-text-tertiary)' }}>
                              {subjectLabel}
                            </Typography.Text>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                            <Typography.Text
                              className="tabular-nums"
                              style={{ fontSize: 11, color: 'var(--zt-text-tertiary)' }}
                            >
                              {item.showTime || item.createdDate || ''}
                            </Typography.Text>
                            <Tooltip
                              title={
                                !writeMode
                                  ? readOnlyHint
                                  : item.read
                                    ? (isEn ? 'Delete message' : '删除此消息')
                                    : (isEn ? 'Mark as read' : '标为已读')
                              }
                            >
                              <Button
                                type="text"
                                size="small"
                                disabled={!writeMode}
                                loading={actingId === item.id}
                                icon={item.read ? <DeleteOutlined style={{ fontSize: 11 }} /> : <CloseOutlined style={{ fontSize: 11 }} />}
                                style={{ width: 20, height: 20, minWidth: 20, color: 'var(--zt-text-tertiary)' }}
                                onClick={() => void handleItemAction(item)}
                              />
                            </Tooltip>
                          </div>
                        </div>

                        <div style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--zt-text-primary)', wordBreak: 'break-word' }}>
                          {item.linkText ? (
                            <>
                              {item.prefixText ? <span>{item.prefixText} </span> : null}
                              {canNavigate ? (
                                <a
                                  onClick={() => handleNavigateObject(item)}
                                  style={{ color: 'var(--zt-primary)', cursor: 'pointer' }}
                                >
                                  {item.linkText}
                                </a>
                              ) : (
                                <Typography.Text style={{ color: 'var(--zt-primary)' }}>{item.linkText}</Typography.Text>
                              )}
                            </>
                          ) : (
                            <span>{item.content}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </Spin>
      </div>

      {/* Footer */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 14px',
          borderTop: '1px solid var(--zt-border-subtle)',
          background: 'var(--zt-bg-surface)',
          borderBottomLeftRadius: 8,
          borderBottomRightRadius: 8,
        }}
      >
        <Button
          type="text"
          size="small"
          icon={<ReloadOutlined spin={loading} />}
          onClick={() => {
            void loadList(tab);
            void refreshUnreadMessages();
          }}
        >
          {isEn ? 'Refresh' : '刷新'}
        </Button>
        <Button
          type="link"
          size="small"
          style={{ paddingRight: 0 }}
          onClick={() => {
            setOpen(false);
            navigate('/messages');
          }}
        >
          {isEn ? 'Open Message Center' : '查看消息中心'} <ArrowRightOutlined />
        </Button>
      </div>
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
      overlayInnerStyle={{ padding: 12, borderRadius: 10 }}
    >
      <Tooltip title={isEn ? 'Messages' : '消息通知'}>
        <Badge count={unreadMessageCount} overflowCount={99} size="small" offset={[-2, 4]}>
          <Button
            type="text"
            aria-label={isEn ? 'Messages' : '消息通知'}
            icon={<BellOutlined style={{ fontSize: 16 }} />}
            style={{ width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          />
        </Badge>
      </Tooltip>
    </Popover>
  );
};
