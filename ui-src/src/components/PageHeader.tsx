import React from 'react';
import { Flex, Space, Typography } from 'antd';
import { SPACE } from '../theme/theme';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  tags?: React.ReactNode;
  extra?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, tags, extra }) => {
  return (
    <Flex justify="space-between" align="flex-end" wrap gap={SPACE.sm} style={{ marginBottom: SPACE.sm }}>
      <Space direction="vertical" size={4} style={{ flex: '1 1 320px', minWidth: 0 }}>
        <Space align="center" size={SPACE.xs} wrap>
          <h1 className="zt-page-title">{title}</h1>
          {tags}
        </Space>
        {subtitle && <Typography.Text className="zt-page-subtitle">{subtitle}</Typography.Text>}
      </Space>
      {extra && <Space wrap size={SPACE.xs}>{extra}</Space>}
    </Flex>
  );
};
