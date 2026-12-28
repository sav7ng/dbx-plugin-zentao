import React from 'react';
import { Card, Flex, Typography } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import { AnimatedNumber } from './AnimatedNumber';

interface KpiCardProps {
  label: string;
  value: number | string;
  suffix?: string;
  hint?: string;
  icon?: React.ReactNode;
  accent?: string;
  active?: boolean;
  onClick?: () => void;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  suffix,
  hint,
  icon,
  accent,
  active,
  onClick,
}) => {
  const classes = [
    'zt-kpi-card',
    onClick ? 'zt-kpi-card--interactive' : '',
    active ? 'zt-kpi-card--active' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Card className={classes} onClick={onClick} bordered>
      <Flex justify="space-between" align="center">
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {label}
        </Typography.Text>
        <span style={{ color: accent || 'var(--zt-text-tertiary)', fontSize: 15 }}>{icon}</span>
      </Flex>
      <Flex justify="space-between" align="flex-end" gap={8}>
        <div className="tabular-nums" style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.1, color: 'var(--zt-text-primary)' }}>
          {typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
          {suffix && (
            <span style={{ fontSize: 12, fontWeight: 400, marginLeft: 4, color: 'var(--zt-text-tertiary)' }}>
              {suffix}
            </span>
          )}
        </div>
        {onClick && <RightOutlined className="zt-kpi-arrow" />}
      </Flex>
      {hint && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {hint}
        </Typography.Text>
      )}
    </Card>
  );
};
