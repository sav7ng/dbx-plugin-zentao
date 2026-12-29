import React from 'react';
import { Empty, Timeline, Typography } from 'antd';
import { useWorkbench } from '../context/WorkbenchContext';
import type { ActionRecord } from '../types/zentao';
import { formatActionLabel } from '../utils/zentaoEnums';

export const ActionHistoryList: React.FC<{ actions?: ActionRecord[]; emptyText?: string }> = ({
  actions,
  emptyText = '-',
}) => {
  const { locale } = useWorkbench();
  if (!actions || actions.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />;
  }
  return (
    <Timeline
      items={actions.map((a) => ({
        key: String(a.id),
        children: (
          <div style={{ lineHeight: 1.5 }}>
            <div>
              <Typography.Text strong>{a.actor || '-'}</Typography.Text>{' '}
              <Typography.Text type="secondary">{formatActionLabel(a.action, locale)}</Typography.Text>{' '}
              <Typography.Text type="secondary" style={{ fontSize: 12 }} className="tabular-nums">
                {a.date}
              </Typography.Text>
            </div>
            {a.comment && (
              <div style={{ marginTop: 4, color: 'var(--zt-text-secondary)', whiteSpace: 'pre-wrap' }}>
                {a.comment}
              </div>
            )}
          </div>
        ),
      }))}
    />
  );
};
