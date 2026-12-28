import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Empty, Progress, Space, Table, Tag } from 'antd';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { PageHeader } from '../components/PageHeader';
import { StatusTag } from '../components/StatusTag';
import { compareDate, compareNumber, compareText } from '../utils/sort';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Execution, Project } from '../types/zentao';

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const { connectionId, locale, t, projects, refreshTick, setPendingExecutionNav } = useWorkbench();
  const [selectedProjectId, setSelectedProjectId] = useState<number>(0);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [loadingExec, setLoadingExec] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (projects.length > 0 && selectedProjectId === 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const loadExecutions = useCallback(async () => {
    if (!connectionId || !selectedProjectId) return;
    setLoadingExec(true);
    setError('');
    try {
      const res = await invokeRPC<{ items: Execution[] }>('zentao/executions/list', {
        connectionId,
        projectId: selectedProjectId,
      });
      setExecutions(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingExec(false);
    }
  }, [connectionId, selectedProjectId]);

  useEffect(() => {
    void loadExecutions();
  }, [loadExecutions, refreshTick]);

  if (!connectionId) return <Empty description={t.noConnectionHint} style={{ padding: 64 }} />;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader title={t.navProjects} />
      {error && <Alert type="error" showIcon message={error} />}

      <Card bordered title={locale === 'en' ? 'Projects' : '项目列表'}>
        <Table<Project>
          rowKey="id"
          size="middle"
          dataSource={projects}
          pagination={{ pageSize: 10 }}
          rowSelection={{
            type: 'radio',
            selectedRowKeys: selectedProjectId ? [selectedProjectId] : [],
            onChange: (keys) => setSelectedProjectId(Number(keys[0] || 0)),
          }}
          onRow={(record) => ({
            onClick: () => setSelectedProjectId(record.id),
            style: { cursor: 'pointer' },
          })}
          columns={[
            { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
            { title: locale === 'en' ? 'Name' : '项目名称', dataIndex: 'name', ellipsis: true, sorter: (a, b) => compareText(a.name, b.name) },
            { title: locale === 'en' ? 'Code' : '代号', dataIndex: 'code', width: 120, sorter: (a, b) => compareText(a.code, b.code) },
            { title: locale === 'en' ? 'Model' : '模型', dataIndex: 'model', width: 108, sorter: (a, b) => compareText(a.model, b.model), render: (v) => v ? <Tag>{v}</Tag> : '-' },
            { title: 'PM', dataIndex: 'pm', width: 110, sorter: (a, b) => compareText(a.pm, b.pm), render: (v) => v || '-' },
            { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
            { title: locale === 'en' ? 'Timeline' : '周期', width: 208, sorter: (a, b) => compareDate(a.begin, b.begin), render: (_, r) => `${r.begin || '-'} ~ ${r.end || '-'}` },
          ]}
        />
      </Card>

      <Card bordered title={locale === 'en' ? 'Executions (Iterations / Stages)' : '所属执行 / 迭代'}>
        <Table<Execution>
          rowKey="id"
          loading={loadingExec}
          size="middle"
          dataSource={executions}
          pagination={{ pageSize: 12 }}
          columns={[
            { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
            { title: locale === 'en' ? 'Name' : '执行名称', dataIndex: 'name', ellipsis: true, sorter: (a, b) => compareText(a.name, b.name) },
            { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
            { title: 'PM', dataIndex: 'pm', width: 100, sorter: (a, b) => compareText(a.pm, b.pm), render: (v) => v || '-' },
            { title: locale === 'en' ? 'Timeline' : '周期', width: 198, sorter: (a, b) => compareDate(a.begin, b.begin), render: (_, r) => `${r.begin || '-'} ~ ${r.end || '-'}` },
            {
              title: locale === 'en' ? 'Progress' : '工时进度',
              width: 188,
              sorter: (a, b) => compareNumber(a.progress, b.progress),
              render: (_, r) => (
                <Space direction="vertical" size={2} style={{ width: '100%' }}>
                  <Progress percent={Math.round(r.progress || 0)} size="small" />
                  <span style={{ fontSize: 11, color: 'var(--zt-text-tertiary)' }} className="tabular-nums">
                    {r.totalConsumed || 0}h / {r.totalLeft || 0}h
                  </span>
                </Space>
              ),
            },
            {
              title: t.actions,
              width: 120,
              render: (_, r) => (
                <Button
                  type="link"
                  size="small"
                  onClick={() => {
                    setPendingExecutionNav({ projectId: r.project || selectedProjectId, executionId: r.id });
                    navigate('/tasks');
                  }}
                >
                  {locale === 'en' ? 'View Tasks' : '查看任务'}
                </Button>
              ),
            },
          ]}
        />
      </Card>
    </Space>
  );
};
