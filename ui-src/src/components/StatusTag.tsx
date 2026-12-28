import React from 'react';
import { Tag } from 'antd';

const STATUS_MAP: Record<string, { color: string; zh: string; en: string }> = {
  wait: { color: 'default', zh: '未开始', en: 'Wait' },
  doing: { color: 'processing', zh: '进行中', en: 'Doing' },
  done: { color: 'success', zh: '已完成', en: 'Done' },
  pause: { color: 'warning', zh: '已暂停', en: 'Paused' },
  cancel: { color: 'default', zh: '已取消', en: 'Cancelled' },
  closed: { color: 'default', zh: '已关闭', en: 'Closed' },
  active: { color: 'processing', zh: '激活', en: 'Active' },
  draft: { color: 'default', zh: '草稿', en: 'Draft' },
  reviewing: { color: 'warning', zh: '评审中', en: 'Reviewing' },
  changed: { color: 'orange', zh: '已变更', en: 'Changed' },
  resolved: { color: 'success', zh: '已解决', en: 'Resolved' },
  normal: { color: 'success', zh: '正常', en: 'Normal' },
  suspended: { color: 'warning', zh: '已挂起', en: 'Suspended' },
};

export const StatusTag: React.FC<{ status?: string; locale?: string }> = ({ status, locale }) => {
  const key = (status || '').toLowerCase();
  const meta = STATUS_MAP[key];
  const label = meta ? (locale === 'en' ? meta.en : meta.zh) : status || '-';
  return (
    <Tag color={meta?.color || 'default'} style={{ margin: 0 }}>
      {label}
    </Tag>
  );
};

export const PriorityTag: React.FC<{ pri?: number }> = ({ pri }) => {
  const n = pri || 0;
  const color = n === 1 ? 'red' : n === 2 ? 'orange' : n === 3 ? 'blue' : 'default';
  return <Tag color={color} style={{ margin: 0 }}>{`P${n || '-'}`}</Tag>;
};

export const SeverityTag: React.FC<{ severity?: number }> = ({ severity }) => {
  const n = severity || 0;
  const color = n === 1 ? 'magenta' : n === 2 ? 'red' : n === 3 ? 'gold' : 'default';
  return <Tag color={color} style={{ margin: 0 }}>{`S${n || '-'}`}</Tag>;
};
