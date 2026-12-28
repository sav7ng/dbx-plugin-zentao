import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CheckOutlined,
  DeleteOutlined,
  MailOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { useWorkbench } from '../context/WorkbenchContext';
import type { MessageItem, MessageListResult } from '../types/zentao';

type MessageTab = 'unread' | 'all';

const NAVIGABLE_OBJECT_TYPES = new Set(['story', 'task', 'bug', 'todo']);

const OBJECT_TYPE_LABELS: Record<string, { zh: string; en: string; color: string }> = {
  story: { zh: '需求', en: 'Story', color: 'gold' },
  task: { zh: '任务', en: 'Task', color: 'blue' },
  bug: { zh: 'Bug', en: 'Bug', color: 'red' },
  todo: { zh: '待办', en: 'Todo', color: 'cyan' },
};

export const MessagesPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    connectionId,
    locale,
    t,
    writeMode,
    refreshTick,
    unreadMessageCount,
    refreshUnreadMessages,
  } = useWorkbench();

  const isEn = locale === 'en';
  const [tab, setTab] = useState<MessageTab>('unread');
  const [objectType, setObjectType] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<number | 'all' | null>(null);
  const [error, setError] = useState('');
  const [data, setData] = useState<MessageListResult | null>(null);

  const load = useCallback(async () => {
    if (!connectionId) return;
    setLoading(true);
    setError('');
    try {
      const res = await invokeRPC<MessageListResult>('zentao/messages/list', {
        connectionId,
        tab,
        objectType,
        keyword,
        limit: 200,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [connectionId, tab, objectType, keyword]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const handleMarkAllRead = async () => {
    if (!connectionId || !writeMode) return;
    setActingId('all');
    try {
      await invokeRPC('zentao/messages/markRead', { connectionId, all: true });
      message.success(isEn ? 'All messages marked as read' : '已全部标为已读');
      await Promise.all([load(), refreshUnreadMessages()]);
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setActingId(null);
    }
  };

  const handleClear = (scope: 'allread' | 'all') => {
    if (!connectionId || !writeMode) return;
    const isAll = scope === 'all';
    Modal.confirm({
      title: isAll
        ? (isEn ? 'Clear all messages?' : '确认清空全部消息？')
        : (isEn ? 'Clear all read messages?' : '确认清空已读消息？'),
      content: isAll
        ? (isEn ? 'This permanently deletes all ZenTao messages.' : '将永久删除禅道中的全部消息，此操作不可撤销。')
        : (isEn ? 'This permanently deletes all read ZenTao messages.' : '将永久删除禅道中的全部已读消息，此操作不可撤销。'),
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
          await Promise.all([load(), refreshUnreadMessages()]);
        } catch (err) {
          message.error(err instanceof Error ? err.message : String(err));
        } finally {
          setActingId(null);
        }
      },
    });
  };

  const handleToggleRead = async (item: MessageItem) => {
    if (!connectionId || !writeMode) return;
    setActingId(item.id);
    try {
      await invokeRPC('zentao/messages/markRead', {
        connectionId,
        id: item.id,
        unread: item.read,
      });
      message.success(
        item.read
          ? (isEn ? 'Marked as unread' : '已标为未读')
          : (isEn ? 'Marked as read' : '已标为已读'),
      );
      await Promise.all([load(), refreshUnreadMessages()]);
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setActingId(null);
    }
  };

  const handleDeleteOne = async (item: MessageItem) => {
    if (!connectionId || !writeMode) return;
    setActingId(item.id);
    try {
      await invokeRPC('zentao/messages/delete', { connectionId, scope: 'single', id: item.id });
      message.success(isEn ? 'Message deleted' : '消息已删除');
      await Promise.all([load(), refreshUnreadMessages()]);
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setActingId(null);
    }
  };

  const handleOpenObject = (item: MessageItem) => {
    const objType = (item.objectType || '').toLowerCase();
    if (objType === 'story') navigate('/stories');
    else if (objType === 'task') navigate('/tasks');
    else if (objType === 'bug') navigate('/bugs');
    else if (objType === 'todo') navigate('/');
  };

  if (!connectionId) {
    return <Empty description={`${t.noConnection} — ${t.noConnectionHint}`} style={{ padding: 64 }} />;
  }

  const unreadCount = data ? data.unreadCount : unreadMessageCount;
  const allCount = data?.allCount ?? 0;
  const groups = data?.groups || [];
  const readOnlyHint = isEn ? 'Enable write mode first' : '请先在右上角解除只读保护';

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navMessages}
        subtitle={
          isEn
            ? 'Date-grouped ZenTao notifications with read/unread management and quick object links'
            : '按日期分组展示禅道站内消息，支持已读/未读管理、批量清空与关联对象快捷跳转'
        }
        extra={
          <Space size={8}>
            <Tooltip title={!writeMode ? readOnlyHint : undefined}>
              <Popconfirm
                disabled={!writeMode || unreadCount === 0}
                title={isEn ? 'Mark all messages as read?' : '确认将全部消息标为已读？'}
                okText={isEn ? 'Confirm' : '确认'}
                cancelText={isEn ? 'Cancel' : '取消'}
                onConfirm={() => void handleMarkAllRead()}
              >
                <Button
                  icon={<CheckOutlined />}
                  disabled={!writeMode || unreadCount === 0}
                  loading={actingId === 'all'}
                >
                  {isEn ? 'Mark all read' : '全部标为已读'}
                </Button>
              </Popconfirm>
            </Tooltip>
            <Tooltip title={!writeMode ? readOnlyHint : undefined}>
              <Button
                icon={<DeleteOutlined />}
                disabled={!writeMode}
                onClick={() => handleClear('allread')}
              >
                {isEn ? 'Clear read' : '清空已读'}
              </Button>
            </Tooltip>
            <Tooltip title={!writeMode ? readOnlyHint : undefined}>
              <Button
                danger
                icon={<DeleteOutlined />}
                disabled={!writeMode}
                onClick={() => handleClear('all')}
              >
                {isEn ? 'Clear all' : '清空全部'}
              </Button>
            </Tooltip>
            <Button
              icon={<ReloadOutlined spin={loading} />}
              onClick={() => {
                void load();
                void refreshUnreadMessages();
              }}
            >
              {t.refresh}
            </Button>
          </Space>
        }
      />

      {error && <Alert type="error" showIcon message={error} />}

      <FilterToolbar>
        <Segmented<MessageTab>
          value={tab}
          onChange={setTab}
          options={[
            {
              value: 'unread',
              label: (
                <Space size={6}>
                  <span>{isEn ? 'Unread' : '未读消息'}</span>
                  <Badge count={unreadCount} showZero overflowCount={999} color="#ff4d4f" style={{ fontSize: 11, boxShadow: 'none' }} />
                </Space>
              ),
            },
            {
              value: 'all',
              label: (
                <Space size={6}>
                  <span>{isEn ? 'All' : '全部消息'}</span>
                  <Badge count={allCount} showZero overflowCount={999} color="#1677ff" style={{ fontSize: 11, boxShadow: 'none' }} />
                </Space>
              ),
            },
          ]}
        />
        <Select
          style={{ width: 136 }}
          value={objectType}
          onChange={setObjectType}
          options={[
            { value: 'all', label: isEn ? 'All types' : '全部类型' },
            { value: 'story', label: isEn ? 'Story' : '需求' },
            { value: 'task', label: isEn ? 'Task' : '任务' },
            { value: 'bug', label: 'Bug' },
            { value: 'todo', label: isEn ? 'Todo' : '待办' },
          ]}
        />
        <Input.Search
          allowClear
          style={{ width: 240, marginLeft: 'auto' }}
          placeholder={t.search}
          onSearch={setKeyword}
          onChange={(e) => { if (!e.target.value) setKeyword(''); }}
        />
      </FilterToolbar>

      <Spin spinning={loading}>
        {groups.length === 0 ? (
          <Card bordered>
            <Empty
              description={tab === 'unread' ? (isEn ? 'No unread messages' : '暂无未读消息') : t.noData}
              style={{ padding: '40px 0' }}
            />
          </Card>
        ) : (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {groups.map((group) => (
              <Card
                key={group.date}
                bordered
                size="small"
                title={
                  <Space size={8}>
                    <Typography.Text strong className="tabular-nums">{group.date}</Typography.Text>
                    <Tag style={{ margin: 0 }}>{group.items.length}</Tag>
                  </Space>
                }
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {group.items.map((item) => {
                    const objType = (item.objectType || '').toLowerCase();
                    const typeMeta = OBJECT_TYPE_LABELS[objType];
                    const canNavigate = NAVIGABLE_OBJECT_TYPES.has(objType);
                    const subjectLabel = item.subject || (isEn ? 'System Notice' : '系统通知');
                    return (
                      <div
                        key={item.id}
                        style={{
                          background: 'var(--zt-bg-subcard)',
                          border: '1px solid var(--zt-border-subtle)',
                          borderRadius: 8,
                          padding: '10px 14px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                          <Space size={8} wrap>
                            {!item.read && (
                              <span
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: '50%',
                                  background: '#ff4d4f',
                                  display: 'inline-block',
                                }}
                              />
                            )}
                            <Typography.Text style={{ fontSize: 12, color: 'var(--zt-text-secondary)', fontWeight: 500 }}>
                              {subjectLabel}
                            </Typography.Text>
                            {typeMeta && (
                              <Tag color={typeMeta.color} style={{ margin: 0, fontSize: 11 }}>
                                {isEn ? typeMeta.en : typeMeta.zh}
                              </Tag>
                            )}
                            {item.objectID ? (
                              <Tag className="mono-text tabular-nums" style={{ margin: 0, fontSize: 11 }}>
                                #{item.objectID}
                              </Tag>
                            ) : null}
                          </Space>

                          <Space size={6} style={{ flexShrink: 0 }}>
                            <Typography.Text className="tabular-nums" style={{ fontSize: 12, color: 'var(--zt-text-tertiary)' }}>
                              {item.showTime || item.createdDate || ''}
                            </Typography.Text>
                            <Tooltip title={!writeMode ? readOnlyHint : undefined}>
                              <Button
                                type="text"
                                size="small"
                                disabled={!writeMode}
                                loading={actingId === item.id}
                                icon={item.read ? <MailOutlined /> : <CheckOutlined />}
                                onClick={() => void handleToggleRead(item)}
                              >
                                {item.read
                                  ? (isEn ? 'Unread' : '标为未读')
                                  : (isEn ? 'Read' : '标为已读')}
                              </Button>
                            </Tooltip>
                            <Tooltip title={!writeMode ? readOnlyHint : undefined}>
                              <Popconfirm
                                disabled={!writeMode}
                                title={t.confirmDelete}
                                okText={isEn ? 'Delete' : '删除'}
                                cancelText={t.cancel}
                                okButtonProps={{ danger: true }}
                                onConfirm={() => void handleDeleteOne(item)}
                              >
                                <Button
                                  type="text"
                                  size="small"
                                  danger
                                  disabled={!writeMode}
                                  loading={actingId === item.id}
                                  icon={<DeleteOutlined />}
                                />
                              </Popconfirm>
                            </Tooltip>
                          </Space>
                        </div>

                        <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--zt-text-primary)', wordBreak: 'break-word' }}>
                          {item.linkText ? (
                            <>
                              {item.prefixText ? <span>{item.prefixText} </span> : null}
                              {canNavigate ? (
                                <a
                                  onClick={() => handleOpenObject(item)}
                                  style={{ color: 'var(--zt-primary)', fontWeight: 500, cursor: 'pointer' }}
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
              </Card>
            ))}
          </Space>
        )}
      </Spin>
    </Space>
  );
};
