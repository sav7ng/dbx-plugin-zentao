import React, { useMemo, useState } from 'react';
import { Card, Col, Divider, Row, Segmented, Space, Tag, Typography } from 'antd';
import { CheckCircleOutlined, WarningOutlined } from '@ant-design/icons';
import { useWorkbench } from '../context/WorkbenchContext';
import type { MyDashboardData } from '../types/zentao';
import { AnimatedNumber } from './AnimatedNumber';

interface DashboardChartsProps {
  data: MyDashboardData | null;
}

interface BucketItem {
  key: string;
  labelZh: string;
  labelEn: string;
  color: string;
  count: number;
}

function isValidDateString(v?: string): boolean {
  return Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v) && !v.startsWith('0000'));
}

export const DashboardCharts: React.FC<DashboardChartsProps> = ({ data }) => {
  const { locale } = useWorkbench();
  const isEn = locale === 'en';
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [priScope, setPriScope] = useState<'tasks' | 'all'>('tasks');

  // 1. Task status donut data
  const statusStats = useMemo(() => {
    const tasks = data?.assignedTasks || [];
    const counts = { doing: 0, wait: 0, pause: 0, done: 0, closed: 0 };
    for (const t of tasks) {
      const st = (t.status || '').toLowerCase();
      if (st === 'doing') counts.doing += 1;
      else if (st === 'wait') counts.wait += 1;
      else if (st === 'pause') counts.pause += 1;
      else if (st === 'done') counts.done += 1;
      else counts.closed += 1;
    }
    const items: BucketItem[] = [
      { key: 'doing', labelZh: '进行中', labelEn: 'Doing', color: '#1677ff', count: counts.doing },
      { key: 'wait', labelZh: '未开始', labelEn: 'Wait', color: '#94a3b8', count: counts.wait },
      { key: 'pause', labelZh: '已暂停', labelEn: 'Paused', color: '#f59e0b', count: counts.pause },
      { key: 'done', labelZh: '已完成', labelEn: 'Done', color: '#22c55e', count: counts.done },
      { key: 'closed', labelZh: '已关闭/取消', labelEn: 'Closed', color: '#64748b', count: counts.closed },
    ];
    const total = tasks.length;
    const finished = counts.done + counts.closed;
    const completionPct = total > 0 ? Math.round((finished / total) * 100) : 0;
    return { items, total, completionPct };
  }, [data?.assignedTasks]);

  const radius = 48;
  const strokeWidth = 16;
  const circumference = 2 * Math.PI * radius;

  const donutSegments = useMemo(() => {
    if (statusStats.total <= 0) return [];
    let offset = 0;
    return statusStats.items
      .filter((item) => item.count > 0)
      .map((item) => {
        const length = (item.count / statusStats.total) * circumference;
        const seg = { ...item, length, offset };
        offset += length;
        return seg;
      });
  }, [statusStats, circumference]);

  const hoveredItem = hoveredKey
    ? statusStats.items.find((i) => i.key === hoveredKey) || null
    : null;

  // 2. Priority distribution bar chart
  const priorityStats = useMemo(() => {
    const counts = [0, 0, 0, 0];
    const pushPri = (p?: number) => {
      const idx = p && p >= 1 && p <= 4 ? p - 1 : 2;
      counts[idx] += 1;
    };
    for (const t of data?.assignedTasks || []) pushPri(t.pri);
    if (priScope === 'all') {
      for (const b of data?.assignedBugs || []) pushPri(b.pri);
      for (const s of data?.assignedStories || []) pushPri(s.pri);
    }
    const items: BucketItem[] = [
      { key: 'p1', labelZh: 'P1 紧急', labelEn: 'P1 Critical', color: '#ef4444', count: counts[0] },
      { key: 'p2', labelZh: 'P2 高', labelEn: 'P2 High', color: '#f97316', count: counts[1] },
      { key: 'p3', labelZh: 'P3 中', labelEn: 'P3 Normal', color: '#1677ff', count: counts[2] },
      { key: 'p4', labelZh: 'P4 低', labelEn: 'P4 Low', color: '#94a3b8', count: counts[3] },
    ];
    const total = counts.reduce((sum, n) => sum + n, 0);
    return { items, total };
  }, [data, priScope]);

  // 3. Workhour burn & work mix
  const workloadStats = useMemo(() => {
    const tasks = data?.assignedTasks || [];
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let totalEstimate = 0;
    let totalConsumed = 0;
    let totalLeft = 0;
    let dueCount = 0;

    for (const t of tasks) {
      totalEstimate += Number(t.estimate || 0);
      totalConsumed += Number(t.consumed || 0);
      totalLeft += Number(t.left || 0);
      const st = (t.status || '').toLowerCase();
      if (!['done', 'closed', 'cancel'].includes(st) && isValidDateString(t.deadline) && (t.deadline as string).slice(0, 10) <= today) {
        dueCount += 1;
      }
    }

    const burnDenom = totalConsumed + totalLeft;
    const burnPct = burnDenom > 0 ? Math.min(100, Math.round((totalConsumed / burnDenom) * 100)) : 0;

    const todoCount = (data?.todoWaitCount || 0) + (data?.todoDoingCount || 0);
    const taskCount = data?.taskCount || 0;
    const bugCount = data?.bugCount || 0;
    const storyCount = data?.storyCount || 0;
    const mixTotal = todoCount + taskCount + bugCount + storyCount;

    const mixItems: BucketItem[] = [
      { key: 'todo', labelZh: '待办', labelEn: 'Todos', color: '#0ea5e9', count: todoCount },
      { key: 'task', labelZh: '任务', labelEn: 'Tasks', color: '#22c55e', count: taskCount },
      { key: 'bug', labelZh: 'Bug', labelEn: 'Bugs', color: '#ef4444', count: bugCount },
      { key: 'story', labelZh: '需求', labelEn: 'Stories', color: '#f59e0b', count: storyCount },
    ];

    return {
      totalEstimate,
      totalConsumed,
      totalLeft,
      burnPct,
      dueCount,
      mixItems,
      mixTotal,
    };
  }, [data]);

  return (
    <Row gutter={[16, 16]}>
      {/* Card 1: Task Status Donut */}
      <Col xs={24} lg={8}>
        <Card
          bordered
          size="small"
          style={{ height: '100%' }}
          title={isEn ? 'Task Status Breakdown' : '任务状态分布'}
          extra={
            <Typography.Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
              {isEn ? `${statusStats.total} items` : `样本 ${statusStats.total} 条`}
            </Typography.Text>
          }
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, minHeight: 152 }}>
            <div style={{ position: 'relative', width: 132, height: 132, flexShrink: 0 }}>
              <svg width="132" height="132" viewBox="0 0 132 132" aria-label="Task Status Donut">
                <circle
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  stroke="var(--zt-bg-muted)"
                  strokeWidth={strokeWidth}
                />
                {donutSegments.map((seg) => {
                  const isHovered = hoveredKey === seg.key;
                  const dimmed = hoveredKey !== null && !isHovered;
                  return (
                    <circle
                      key={seg.key}
                      cx="66"
                      cy="66"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                      strokeDasharray={`${seg.length} ${circumference}`}
                      strokeDashoffset={-seg.offset}
                      transform="rotate(-90 66 66)"
                      className="zt-donut-seg"
                      style={{ opacity: dimmed ? 0.35 : 1 }}
                      onMouseEnter={() => setHoveredKey(seg.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                    />
                  );
                })}
              </svg>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                  textAlign: 'center',
                }}
              >
                <span className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.1, color: 'var(--zt-text-primary)' }}>
                  <AnimatedNumber
                    value={hoveredItem ? hoveredItem.count : statusStats.completionPct}
                    suffix={hoveredItem ? '' : '%'}
                    duration={460}
                    bounceOnChange={false}
                  />
                </span>
                <span style={{ fontSize: 11, color: 'var(--zt-text-tertiary)', marginTop: 2 }}>
                  {hoveredItem
                    ? (isEn ? hoveredItem.labelEn : hoveredItem.labelZh)
                    : (isEn ? 'Completed' : '完成率')}
                </span>
              </div>
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0 }}>
              {statusStats.items.map((item) => {
                const pct = statusStats.total > 0 ? Math.round((item.count / statusStats.total) * 100) : 0;
                const isActive = hoveredKey === item.key;
                return (
                  <div
                    key={item.key}
                    onMouseEnter={() => setHoveredKey(item.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '2px 6px',
                      marginInline: -6,
                      borderRadius: 6,
                      cursor: 'pointer',
                      background: isActive ? 'var(--zt-bg-muted)' : 'transparent',
                      transition: 'background-color 140ms ease',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: item.color,
                          flexShrink: 0,
                        }}
                      />
                      <Typography.Text style={{ fontSize: 12, color: 'var(--zt-text-secondary)' }} ellipsis>
                        {isEn ? item.labelEn : item.labelZh}
                      </Typography.Text>
                    </span>
                    <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--zt-text-primary)', flexShrink: 0 }}>
                      <strong>{item.count}</strong>{' '}
                      <span style={{ color: 'var(--zt-text-tertiary)', fontSize: 11 }}>{pct}%</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      </Col>

      {/* Card 2: Priority Distribution */}
      <Col xs={24} lg={8}>
        <Card
          bordered
          size="small"
          style={{ height: '100%' }}
          title={isEn ? 'Priority Distribution' : '优先级分布'}
          extra={
            <Segmented<'tasks' | 'all'>
              size="small"
              value={priScope}
              onChange={setPriScope}
              options={[
                { value: 'tasks', label: isEn ? 'Tasks' : '任务' },
                { value: 'all', label: isEn ? 'All' : '全部' },
              ]}
            />
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 13, minHeight: 152 }}>
            {priorityStats.items.map((item) => {
              const pct = priorityStats.total > 0 ? Math.round((item.count / priorityStats.total) * 100) : 0;
              const widthPct = item.count > 0 ? Math.max(4, pct) : 0;
              return (
                <div key={item.key} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
                    <Typography.Text style={{ color: 'var(--zt-text-secondary)', fontSize: 12 }}>
                      {isEn ? item.labelEn : item.labelZh}
                    </Typography.Text>
                    <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--zt-text-primary)' }}>
                      <strong>{item.count}</strong>{' '}
                      <span style={{ color: 'var(--zt-text-tertiary)', fontSize: 11 }}>{pct}%</span>
                    </span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: 8,
                      borderRadius: 999,
                      background: 'var(--zt-bg-muted)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      className="zt-bar-fill"
                      style={{
                        width: `${widthPct}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: item.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </Col>

      {/* Card 3: Workhour Progress & Work Mix */}
      <Col xs={24} lg={8}>
        <Card
          bordered
          size="small"
          style={{ height: '100%' }}
          title={isEn ? 'Workhours & Work Mix' : '工时进度与工作构成'}
          extra={
            workloadStats.dueCount > 0 ? (
              <Tag color="error" icon={<WarningOutlined />} style={{ margin: 0, fontSize: 11 }}>
                {isEn ? `${workloadStats.dueCount} due` : `到期 ${workloadStats.dueCount}`}
              </Tag>
            ) : (
              <Tag color="success" icon={<CheckCircleOutlined />} style={{ margin: 0, fontSize: 11 }}>
                {isEn ? 'On track' : '节奏良好'}
              </Tag>
            )
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 152 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <Typography.Text style={{ fontSize: 12, color: 'var(--zt-text-secondary)' }}>
                  {isEn ? 'Burn Progress (Consumed / Total)' : '工时消耗进度'}
                </Typography.Text>
                <Typography.Text strong className="tabular-nums" style={{ fontSize: 13, color: 'var(--zt-primary)' }}>
                  <AnimatedNumber value={workloadStats.burnPct} suffix="%" duration={540} />
                </Typography.Text>
              </div>
              <div
                style={{
                  width: '100%',
                  height: 10,
                  borderRadius: 999,
                  background: 'var(--zt-bg-muted)',
                  overflow: 'hidden',
                }}
              >
                <div
                  className="zt-bar-fill"
                  style={{
                    width: `${workloadStats.burnPct}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: 'linear-gradient(90deg, #1677ff 0%, #0ea5e9 100%)',
                  }}
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 8,
                  marginTop: 12,
                }}
              >
                {[
                  { label: isEn ? 'Estimate' : '预计总工时', value: workloadStats.totalEstimate },
                  { label: isEn ? 'Consumed' : '已消耗', value: workloadStats.totalConsumed },
                  { label: isEn ? 'Remaining' : '剩余工时', value: workloadStats.totalLeft },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    style={{
                      background: 'var(--zt-bg-subcard)',
                      border: '1px solid var(--zt-border-subtle)',
                      borderRadius: 8,
                      padding: '6px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 600, color: 'var(--zt-text-primary)' }}>
                      <AnimatedNumber
                        value={metric.value}
                        decimals={Number.isInteger(metric.value) ? 0 : 1}
                        suffix="h"
                        duration={560}
                      />
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--zt-text-tertiary)' }}>{metric.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <Divider style={{ margin: '10px 0 8px' }} />

            <div>
              <div
                style={{
                  display: 'flex',
                  width: '100%',
                  height: 8,
                  borderRadius: 999,
                  overflow: 'hidden',
                  background: 'var(--zt-bg-muted)',
                  marginBottom: 8,
                }}
              >
                {workloadStats.mixTotal > 0 &&
                  workloadStats.mixItems.map((item) => {
                    if (item.count <= 0) return null;
                    const pct = (item.count / workloadStats.mixTotal) * 100;
                    return (
                      <div
                        key={item.key}
                        className="zt-bar-fill"
                        title={`${isEn ? item.labelEn : item.labelZh}: ${item.count}`}
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: item.color,
                        }}
                      />
                    );
                  })}
              </div>
              <Space size={10} wrap style={{ fontSize: 11.5 }}>
                {workloadStats.mixItems.map((item) => (
                  <span key={item.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: item.color,
                      }}
                    />
                    <span style={{ color: 'var(--zt-text-secondary)' }}>
                      {isEn ? item.labelEn : item.labelZh}
                    </span>
                    <strong className="tabular-nums" style={{ color: 'var(--zt-text-primary)' }}>
                      {item.count}
                    </strong>
                  </span>
                ))}
              </Space>
            </div>
          </div>
        </Card>
      </Col>
    </Row>
  );
};
