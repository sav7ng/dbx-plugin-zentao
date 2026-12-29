import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Segmented,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
} from 'antd';
import {
  CalendarOutlined,
  CheckOutlined,
  DownOutlined,
  EditOutlined,
  LoginOutlined,
  MessageOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  UpOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { DynamicWorkReportAction } from '../components/DynamicWorkReportAction';
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { useWorkbench } from '../context/WorkbenchContext';
import type { DynamicItem, MyDynamicsResult } from '../types/zentao';
import { formatActionLabel } from '../utils/zentaoEnums';

type PeriodKey = 'all' | 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth';

const PERIODS: Array<{ value: PeriodKey; zh: string; en: string }> = [
  { value: 'all', zh: '全部', en: 'All' },
  { value: 'today', zh: '今天', en: 'Today' },
  { value: 'yesterday', zh: '昨天', en: 'Yesterday' },
  { value: 'thisWeek', zh: '本周', en: 'This Week' },
  { value: 'lastWeek', zh: '上周', en: 'Last Week' },
  { value: 'thisMonth', zh: '本月', en: 'This Month' },
  { value: 'lastMonth', zh: '上月', en: 'Last Month' },
];

function getInitials(name?: string): string {
  const s = (name || 'U').trim();
  if (!s) return 'U';
  if (/[\u4e00-\u9fff]/.test(s)) {
    return s.length >= 3 ? s.slice(-1) : s.slice(0, 1);
  }
  return s.slice(0, 1).toUpperCase();
}

function getActionVisual(action: string): {
  color: string;
  bg: string;
  tagColor: string;
  icon: React.ReactNode;
} {
  const a = (action || '').toLowerCase();
  if (a.includes('finish') || a.includes('resolve') || a.includes('close') || a.includes('pass')) {
    return { color: '#16a34a', bg: 'rgba(34, 197, 94, 0.14)', tagColor: 'success', icon: <CheckOutlined /> };
  }
  if (a.includes('create') || a.includes('open')) {
    return { color: '#1677ff', bg: 'rgba(22, 119, 255, 0.14)', tagColor: 'processing', icon: <PlusOutlined /> };
  }
  if (a.includes('start') || a.includes('restart') || a.includes('activate')) {
    return { color: '#0284c7', bg: 'rgba(14, 165, 233, 0.15)', tagColor: 'cyan', icon: <PlayCircleOutlined /> };
  }
  if (a.includes('comment') || a.includes('review')) {
    return { color: '#7c3aed', bg: 'rgba(139, 92, 246, 0.14)', tagColor: 'purple', icon: <MessageOutlined /> };
  }
  if (a.includes('assign') || a.includes('edit') || a.includes('change')) {
    return { color: '#d97706', bg: 'rgba(245, 158, 11, 0.16)', tagColor: 'warning', icon: <EditOutlined /> };
  }
  return { color: '#1677ff', bg: 'rgba(22, 119, 255, 0.12)', tagColor: 'default', icon: <EditOutlined /> };
}

export const MyDynamicsPage: React.FC = () => {
  const navigate = useNavigate();
  const { connectionId, locale, t, refreshTick, setPendingExecutionNav } = useWorkbench();
  const isEn = locale === 'en';
  const [period, setPeriod] = useState<PeriodKey>('today');
  const [hideLogin, setHideLogin] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<MyDynamicsResult | null>(null);
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!connectionId) return;
    setLoading(true);
    setError('');
    try {
      const res = await invokeRPC<MyDynamicsResult>('zentao/my/dynamics', {
        connectionId,
        type: period,
        hideLogin,
        keyword,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [connectionId, period, hideLogin, keyword]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const handleOpenObject = (item: DynamicItem) => {
    if (item.objectType === 'task') {
      if (item.execution) {
        setPendingExecutionNav({
          projectId: item.project || 0,
          executionId: item.execution,
          taskId: item.objectID,
        });
      }
      navigate('/tasks');
    } else if (item.objectType === 'bug') {
      navigate('/bugs');
    } else if (item.objectType === 'story') {
      navigate('/stories');
    }
  };

  const toggleDate = (date: string) => {
    setCollapsedDates((prev) => ({ ...prev, [date]: !prev[date] }));
  };

  if (!connectionId) {
    return <Empty description={`${t.noConnection} — ${t.noConnectionHint}`} style={{ padding: 64 }} />;
  }

  const periodOptions = PERIODS.map((p) => {
    const label = isEn ? p.en : p.zh;
    const isActive = period === p.value;
    return {
      value: p.value,
      label: isActive && data ? (
        <Space size={6}>
          <span>{label}</span>
          <Badge
            count={data.total}
            showZero
            overflowCount={999}
            color="#1677ff"
            style={{ fontSize: 11, boxShadow: 'none' }}
          />
        </Space>
      ) : (
        label
      ),
    };
  });

  const groups = data?.groups || [];
  const allCollapsed = groups.length > 0 && groups.every((g) => collapsedDates[g.date]);

  const handleToggleAll = () => {
    if (allCollapsed) {
      setCollapsedDates({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of groups) next[g.date] = true;
      setCollapsedDates(next);
    }
  };

  return (
    <Space direction="vertical" size={18} style={{ width: '100%' }}>
      <PageHeader
        title={t.navDynamics}
        subtitle={
          isEn
            ? 'Spacious activity timeline grouped by date from ZenTao (m=my&f=dynamic)'
            : '按日期分组展示禅道个人操作时间线（支持隐藏登录/退出、展开折叠与关联对象跳转）'
        }
        extra={<DynamicWorkReportAction activePeriod={period} currentData={data} />}
      />

      {error && <Alert type="error" showIcon message={error} />}

      <FilterToolbar>
        <Segmented<PeriodKey>
          value={period}
          onChange={setPeriod}
          options={periodOptions}
        />
        <Space size={12} style={{ marginLeft: 'auto' }}>
          {groups.length > 1 && (
            <Button
              size="small"
              type="text"
              icon={allCollapsed ? <DownOutlined /> : <UpOutlined />}
              onClick={handleToggleAll}
            >
              {allCollapsed
                ? (isEn ? 'Expand all' : '全部展开')
                : (isEn ? 'Collapse all' : '全部折叠')}
            </Button>
          )}
          <Space size={6}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {isEn ? 'Hide login/logout' : '隐藏登录/退出'}
            </Typography.Text>
            <Switch size="small" checked={hideLogin} onChange={setHideLogin} />
          </Space>
        </Space>
        <Input.Search
          allowClear
          style={{ width: 220 }}
          placeholder={t.search}
          onSearch={setKeyword}
          onChange={(e) => { if (!e.target.value) setKeyword(''); }}
        />
      </FilterToolbar>

      <Spin spinning={loading}>
        {groups.length === 0 ? (
          <Card bordered>
            <Empty description={t.noData} style={{ padding: '48px 0' }} />
          </Card>
        ) : (
          <Space direction="vertical" size={18} style={{ width: '100%' }}>
            {groups.map((group) => {
              const isCollapsed = Boolean(collapsedDates[group.date]);
              const workCount = group.items.filter((i) => i.objectType !== 'user').length;
              return (
                <Card
                  key={group.date}
                  bordered
                  bodyStyle={{ padding: isCollapsed ? 0 : '20px 24px 22px' }}
                  title={
                    <Space size={10} wrap>
                      <CalendarOutlined style={{ color: 'var(--zt-primary)', fontSize: 15 }} />
                      <Typography.Text strong className="tabular-nums" style={{ fontSize: 15 }}>
                        {group.date}
                      </Typography.Text>
                      <Tag style={{ margin: 0, borderRadius: 999, paddingInline: 10 }}>
                        {isEn ? `${group.items.length} events` : `${group.items.length} 条动态`}
                      </Tag>
                      {workCount > 0 && (
                        <Tag color="blue" style={{ margin: 0, borderRadius: 999, paddingInline: 10 }}>
                          {isEn ? `${workCount} R&D actions` : `研发操作 ${workCount} 条`}
                        </Tag>
                      )}
                    </Space>
                  }
                  extra={
                    <Button
                      type="text"
                      size="small"
                      icon={isCollapsed ? <DownOutlined /> : <UpOutlined />}
                      onClick={() => toggleDate(group.date)}
                    >
                      {isCollapsed ? (isEn ? 'Expand' : '展开') : (isEn ? 'Collapse' : '折叠')}
                    </Button>
                  }
                >
                  {!isCollapsed && (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {group.items.map((item, idx) => {
                        const isUserAction = item.objectType === 'user';
                        const isLast = idx === group.items.length - 1;
                        const isClickable =
                          item.objectType === 'task' ||
                          item.objectType === 'bug' ||
                          item.objectType === 'story';
                        const visual = getActionVisual(item.action);

                        return (
                          <div key={item.id} className="zt-timeline-row">
                            {/* Column 1: Time */}
                            <div
                              className="tabular-nums mono-text"
                              style={{
                                textAlign: 'right',
                                fontSize: 12.5,
                                color: 'var(--zt-text-tertiary)',
                                paddingTop: isUserAction ? 9 : 13,
                                lineHeight: 1.2,
                              }}
                            >
                              {item.time || '--:--'}
                            </div>

                            {/* Column 2: Node + Rail */}
                            <div className="zt-timeline-rail">
                              {isUserAction ? (
                                <span
                                  style={{
                                    width: 10,
                                    height: 10,
                                    marginTop: 12,
                                    borderRadius: '50%',
                                    background: 'var(--zt-border-strong)',
                                    boxShadow: '0 0 0 4px var(--zt-bg-muted)',
                                    flexShrink: 0,
                                  }}
                                />
                              ) : (
                                <span
                                  style={{
                                    width: 24,
                                    height: 24,
                                    marginTop: 8,
                                    borderRadius: '50%',
                                    background: visual.bg,
                                    color: visual.color,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: 11.5,
                                    flexShrink: 0,
                                  }}
                                >
                                  {visual.icon}
                                </span>
                              )}
                              {!isLast && <span className="zt-timeline-line" />}
                            </div>

                            {/* Column 3: Content */}
                            {isUserAction ? (
                              <div className="zt-timeline-card--muted">
                                <Space size={8} wrap>
                                  <LoginOutlined style={{ color: 'var(--zt-text-tertiary)', fontSize: 12 }} />
                                  <Typography.Text style={{ fontSize: 12.5, color: 'var(--zt-text-secondary)', fontWeight: 500 }}>
                                    {item.actorName || item.actor}
                                  </Typography.Text>
                                  <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
                                    {item.actionLabel || formatActionLabel(item.action, locale)}
                                  </Typography.Text>
                                </Space>
                              </div>
                            ) : (
                              <div className="zt-timeline-card">
                                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                                  <Avatar
                                    size={22}
                                    style={{
                                      background: 'linear-gradient(135deg, #1677ff 0%, #0ea5e9 100%)',
                                      color: '#fff',
                                      fontSize: 11,
                                      fontWeight: 600,
                                      flexShrink: 0,
                                    }}
                                  >
                                    {getInitials(item.actorName || item.actor)}
                                  </Avatar>
                                  <Typography.Text strong style={{ fontSize: 13.5 }}>
                                    {item.actorName || item.actor}
                                  </Typography.Text>
                                  <Tag
                                    color={visual.tagColor}
                                    style={{ margin: 0, fontSize: 11.5, borderRadius: 999, paddingInline: 8 }}
                                  >
                                    {item.actionLabel || formatActionLabel(item.action, locale)}
                                  </Tag>
                                  {item.objectLabel && (
                                    <Tag style={{ margin: 0, fontSize: 11.5 }}>
                                      {item.objectLabel}
                                    </Tag>
                                  )}
                                  {item.objectID > 0 && (
                                    <CopyableId id={item.objectID} prefix="#" asTag />
                                  )}
                                </div>

                                {item.objectName && (
                                  <div style={{ marginTop: 8, fontSize: 14, lineHeight: 1.6, fontWeight: 500 }}>
                                    {isClickable ? (
                                      <a
                                        onClick={() => handleOpenObject(item)}
                                        style={{ color: 'var(--zt-primary)', cursor: 'pointer' }}
                                      >
                                        {item.objectName}
                                      </a>
                                    ) : (
                                      <Typography.Text style={{ fontSize: 14, fontWeight: 500 }}>
                                        {item.objectName}
                                      </Typography.Text>
                                    )}
                                  </div>
                                )}

                                {item.comment && (
                                  <div
                                    style={{
                                      marginTop: 10,
                                      fontSize: 12.5,
                                      lineHeight: 1.6,
                                      color: 'var(--zt-text-secondary)',
                                      background: 'var(--zt-bg-surface)',
                                      border: '1px solid var(--zt-border-subtle)',
                                      borderLeft: '3px solid var(--zt-primary)',
                                      borderRadius: 6,
                                      padding: '8px 12px',
                                      whiteSpace: 'pre-wrap',
                                    }}
                                  >
                                    {item.comment}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </Space>
        )}
      </Spin>
    </Space>
  );
};
