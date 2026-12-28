import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Card,
  Collapse,
  Empty,
  Input,
  Segmented,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
} from 'antd';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { useWorkbench } from '../context/WorkbenchContext';
import type { DynamicItem, MyDynamicsResult } from '../types/zentao';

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

export const MyDynamicsPage: React.FC = () => {
  const navigate = useNavigate();
  const { connectionId, locale, t, refreshTick, setPendingExecutionNav } = useWorkbench();
  const [period, setPeriod] = useState<PeriodKey>('today');
  const [hideLogin, setHideLogin] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<MyDynamicsResult | null>(null);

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
        setPendingExecutionNav({ projectId: item.project || 0, executionId: item.execution });
      }
      navigate('/tasks');
    } else if (item.objectType === 'bug') {
      navigate('/bugs');
    } else if (item.objectType === 'story') {
      navigate('/stories');
    }
  };

  if (!connectionId) {
    return <Empty description={`${t.noConnection} — ${t.noConnectionHint}`} style={{ padding: 64 }} />;
  }

  const periodOptions = PERIODS.map((p) => {
    const label = locale === 'en' ? p.en : p.zh;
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

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navDynamics}
        subtitle={
          locale === 'en'
            ? 'Activity timeline grouped by date from ZenTao (m=my&f=dynamic)'
            : '按日期分组展示禅道个人操作时间线（支持隐藏登录/退出事件）'
        }
      />

      {error && <Alert type="error" showIcon message={error} />}

      <FilterToolbar>
        <Segmented<PeriodKey>
          value={period}
          onChange={setPeriod}
          options={periodOptions}
        />
        <Space size={6} style={{ marginLeft: 'auto' }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {locale === 'en' ? 'Hide login/logout' : '隐藏登录/退出'}
          </Typography.Text>
          <Switch size="small" checked={hideLogin} onChange={setHideLogin} />
        </Space>
        <Input.Search
          allowClear
          style={{ width: 210 }}
          placeholder={t.search}
          onSearch={setKeyword}
          onChange={(e) => { if (!e.target.value) setKeyword(''); }}
        />
      </FilterToolbar>

      <Card bordered>
        <Spin spinning={loading}>
          {groups.length === 0 ? (
            <Empty description={t.noData} style={{ padding: '40px 0' }} />
          ) : (
            <Collapse
              ghost
              defaultActiveKey={groups.map((g) => g.date)}
              items={groups.map((group) => ({
                key: group.date,
                label: (
                  <Space size={8}>
                    <Typography.Text strong>{group.date}</Typography.Text>
                    <Tag style={{ margin: 0 }}>{group.items.length}</Tag>
                  </Space>
                ),
                children: (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      borderLeft: '1px solid var(--zt-border-subtle)',
                      marginLeft: 66,
                      paddingLeft: 18,
                      gap: 12,
                    }}
                  >
                    {group.items.map((item) => {
                      const isUserAction = item.objectType === 'user';
                      const isClickable =
                        item.objectType === 'task' ||
                        item.objectType === 'bug' ||
                        item.objectType === 'story';
                      return (
                        <div
                          key={item.id}
                          style={{
                            position: 'relative',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                          }}
                        >
                          <span
                            className="tabular-nums mono-text"
                            style={{
                              position: 'absolute',
                              left: -80,
                              top: 2,
                              width: 50,
                              textAlign: 'right',
                              fontSize: 12,
                              color: 'var(--zt-text-tertiary)',
                            }}
                          >
                            {item.time || ''}
                          </span>
                          <span
                            style={{
                              position: 'absolute',
                              left: -23,
                              top: 7,
                              width: 9,
                              height: 9,
                              borderRadius: '50%',
                              background: item.major ? '#22c55e' : 'var(--zt-border-strong)',
                              boxShadow: item.major
                                ? '0 0 0 3px rgba(34, 197, 94, 0.18)'
                                : '0 0 0 3px var(--zt-bg-muted)',
                            }}
                          />
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, lineHeight: 1.6 }}>
                            <Typography.Text strong>{item.actorName || item.actor}</Typography.Text>
                            <Typography.Text type="secondary">{item.actionLabel || item.action}</Typography.Text>
                            {!isUserAction && item.objectLabel && (
                              <Typography.Text type="secondary">{item.objectLabel}</Typography.Text>
                            )}
                            {!isUserAction && item.objectID > 0 && (
                              <Tag className="mono-text tabular-nums" style={{ margin: 0, paddingInline: 6, fontSize: 12 }}>
                                {item.objectID}
                              </Tag>
                            )}
                            {!isUserAction && item.objectName && (
                              isClickable ? (
                                <a
                                  onClick={() => handleOpenObject(item)}
                                  style={{ color: '#1677ff', fontWeight: 500 }}
                                >
                                  {item.objectName}
                                </a>
                              ) : (
                                <Typography.Text>{item.objectName}</Typography.Text>
                              )
                            )}
                          </div>
                          {item.comment && (
                            <div
                              style={{
                                fontSize: 12,
                                color: 'var(--zt-text-secondary)',
                                background: 'var(--zt-bg-subcard)',
                                border: '1px solid var(--zt-border-subtle)',
                                borderRadius: 6,
                                padding: '6px 10px',
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {item.comment}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ),
              }))}
            />
          )}
        </Spin>
      </Card>
    </Space>
  );
};
