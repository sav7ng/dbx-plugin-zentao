import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  message,
} from 'antd';
import { ClockCircleOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { invokeRPC } from '../bridge/dbx';
import { ActionHistoryList } from '../components/ActionHistoryList';
import { CopyableId } from '../components/CopyableId';
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { SafeHtml } from '../components/SafeHtml';
import { PriorityTag, StatusTag } from '../components/StatusTag';
import { compareDate, compareNumber, compareText } from '../utils/sort';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Execution, PagedResult, Task } from '../types/zentao';

export const TasksPage: React.FC = () => {
  const {
    connectionId,
    locale,
    t,
    writeMode,
    refreshTick,
    status,
    projects,
    users,
    pendingExecutionNav,
    setPendingExecutionNav,
    remember,
    recall,
  } = useWorkbench();

  const currentAccount = status?.profile?.account || '';
  const assigneeInitRef = useRef(Boolean(currentAccount));
  const [projectId, setProjectId] = useState(0);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [executionId, setExecutionId] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState(currentAccount);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PagedResult<Task>>({ items: [], total: 0, page: 1, limit: 50 });
  const [detail, setDetail] = useState<Task | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm();
  const [transForm] = Form.useForm();
  const [workhourForm] = Form.useForm();

  // Consume deep-link navigation from ProjectsPage / MyDashboardPage.
  useEffect(() => {
    if (pendingExecutionNav) {
      if (pendingExecutionNav.projectId > 0) setProjectId(pendingExecutionNav.projectId);
      setExecutionId(pendingExecutionNav.executionId);
      setPendingExecutionNav(null);
      return;
    }
    if (projects.length > 0 && projectId === 0) {
      void recall<number>('lastProjectId').then((saved) => {
        if (saved && projects.some((p) => p.id === saved)) {
          setProjectId(saved);
        } else {
          setProjectId(projects[0].id);
        }
      });
    }
  }, [pendingExecutionNav, setPendingExecutionNav, projects, projectId, recall]);

  useEffect(() => {
    if (!connectionId || !projectId) return;
    invokeRPC<{ items: Execution[] }>('zentao/executions/list', { connectionId, projectId })
      .then((res) => {
        const items = res.items || [];
        setExecutions(items);
        if (items.length > 0 && !items.some((e) => e.id === executionId)) {
          setExecutionId(items[0].id);
        }
      })
      .catch(() => {});
  }, [connectionId, projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadTasks = useCallback(async () => {
    if (!connectionId || !executionId) return;
    setLoading(true);
    setError('');
    try {
      const res = await invokeRPC<PagedResult<Task>>('zentao/tasks/list', {
        connectionId,
        executionId,
        status: statusFilter,
        assignedTo: assigneeFilter,
        keyword,
        page: 1,
        limit: 100,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [connectionId, executionId, statusFilter, assigneeFilter, keyword]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks, refreshTick]);

  useEffect(() => {
    if (currentAccount && !assigneeInitRef.current) {
      assigneeInitRef.current = true;
      setAssigneeFilter(currentAccount);
    }
  }, [currentAccount]);

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (status?.profile?.account) {
      map.set(status.profile.account, status.profile.realname || status.profile.account);
    }
    for (const u of users) {
      if (u.account) map.set(u.account, u.realname || u.account);
    }
    for (const item of result.items) {
      if (item.assignedTo && item.assignedTo !== 'closed' && !map.has(item.assignedTo)) {
        map.set(item.assignedTo, item.assignedName || item.assignedTo);
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([account, name]) => ({
        value: account,
        label: name && name !== account ? `${name} (${account})` : account,
      }));
  }, [status?.profile, users, result.items]);

  const openDetail = async (id: number) => {
    try {
      const task = await invokeRPC<Task>('zentao/tasks/get', { connectionId, id });
      setDetail(task);
      transForm.resetFields();
      transForm.setFieldsValue({ action: 'start', left: task.left });
      workhourForm.resetFields();
      workhourForm.setFieldsValue({
        date: new Date().toISOString().slice(0, 10),
        consumed: 1,
        left: Math.max(0, (task.left || 0) - 1),
      });
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreate = async () => {
    try {
      const vals = await form.validateFields();
      await invokeRPC('zentao/tasks/create', { connectionId, execution: executionId, ...vals });
      message.success('Created');
      setCreateOpen(false);
      form.resetFields();
      void loadTasks();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleTransition = async () => {
    if (!detail) return;
    try {
      const vals = await transForm.validateFields();
      await invokeRPC('zentao/tasks/transition', {
        connectionId,
        id: detail.id,
        executionId: detail.execution || executionId,
        ...vals,
      });
      message.success('OK');
      void openDetail(detail.id);
      void loadTasks();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleRecordWorkhour = async () => {
    if (!detail) return;
    try {
      const vals = await workhourForm.validateFields();
      await invokeRPC('zentao/tasks/recordWorkhour', { connectionId, taskId: detail.id, ...vals });
      message.success('Workhour recorded');
      void openDetail(detail.id);
      void loadTasks();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await invokeRPC('zentao/tasks/delete', { connectionId, id });
      message.success('Deleted');
      setDetail(null);
      void loadTasks();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  if (!connectionId) return <Empty description={t.noConnectionHint} style={{ padding: 64 }} />;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navTasks}
        extra={
          <Button type="primary" icon={<PlusOutlined />} disabled={!writeMode || !executionId} onClick={() => setCreateOpen(true)}>
            {t.create}
          </Button>
        }
      />
      {error && <Alert type="error" showIcon message={error} />}

      <FilterToolbar>
        <Select
          style={{ minWidth: 200 }}
          placeholder={t.project}
          value={projectId || undefined}
          options={projects.map((p) => ({ value: p.id, label: `#${p.id} ${p.name}` }))}
          onChange={(v) => {
            setProjectId(v);
            void remember('lastProjectId', v);
          }}
        />
        <Select
          style={{ minWidth: 200 }}
          placeholder={t.execution}
          value={executionId || undefined}
          options={executions.map((e) => ({ value: e.id, label: `#${e.id} ${e.name}` }))}
          onChange={setExecutionId}
        />
        <Select
          style={{ width: 130 }}
          value={statusFilter}
          onChange={setStatusFilter}
          options={['all', 'wait', 'doing', 'done', 'pause', 'cancel', 'closed'].map((v) => ({ value: v, label: v === 'all' ? t.all : v }))}
        />
        <Select
          allowClear
          showSearch
          filterOption={(input, option) =>
            String(option?.label ?? '').toLowerCase().includes(input.toLowerCase()) ||
            String(option?.value ?? '').toLowerCase().includes(input.toLowerCase())
          }
          style={{ width: 190 }}
          placeholder={t.assignee}
          value={assigneeFilter || undefined}
          options={assigneeOptions}
          onChange={(v) => setAssigneeFilter(v || '')}
        />
        <Input.Search
          allowClear
          style={{ width: 220 }}
          placeholder={t.search}
          onSearch={setKeyword}
          onChange={(e) => { if (!e.target.value) setKeyword(''); }}
        />
      </FilterToolbar>

      <Card bordered>
        <Table<Task>
          rowKey="id"
          loading={loading}
          size="middle"
          dataSource={result.items}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          columns={[
            { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
            { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
            {
              title: t.title,
              dataIndex: 'name',
              ellipsis: true,
              sorter: (a, b) => compareText(a.name, b.name),
              render: (val, row) => <a onClick={() => void openDetail(row.id)}>{val}</a>,
            },
            { title: t.type, dataIndex: 'type', width: 96, sorter: (a, b) => compareText(a.type, b.type) },
            { title: t.status, dataIndex: 'status', width: 104, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
            {
              title: t.assignee,
              dataIndex: 'assignedName',
              width: 112,
              sorter: (a, b) => compareText(a.assignedName || a.assignedTo, b.assignedName || b.assignedTo),
              render: (v, r) => v || r.assignedTo || '-',
            },
            { title: t.estimate, dataIndex: 'estimate', width: 92, sorter: (a, b) => compareNumber(a.estimate, b.estimate) },
            { title: t.consumed, dataIndex: 'consumed', width: 92, sorter: (a, b) => compareNumber(a.consumed, b.consumed) },
            { title: t.left, dataIndex: 'left', width: 92, sorter: (a, b) => compareNumber(a.left, b.left) },
            { title: t.deadline, dataIndex: 'deadline', width: 118, sorter: (a, b) => compareDate(a.deadline, b.deadline) },
          ]}
        />
      </Card>

      <Modal open={createOpen} title={`${t.create} Task`} onCancel={() => setCreateOpen(false)} onOk={() => void handleCreate()} width={600}>
        <Form form={form} layout="vertical" initialValues={{ type: 'devel', pri: 3 }}>
          <Form.Item name="name" label={t.title} rules={[{ required: true }]}><Input /></Form.Item>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="type" label={t.type}><Select options={['devel', 'design', 'test', 'request', 'study', 'discuss', 'ui', 'affair', 'misc'].map((v) => ({ value: v, label: v }))} /></Form.Item></Col>
            <Col span={8}><Form.Item name="pri" label={t.priority}><InputNumber min={1} max={4} style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={8}><Form.Item name="estimate" label={t.estimate}><InputNumber min={0} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="assignedTo" label={t.assignee}>
                <Select allowClear showSearch optionFilterProp="label" options={assigneeOptions} />
              </Form.Item>
            </Col>
            <Col span={8}><Form.Item name="estStarted" label={locale === 'en' ? 'Start Date' : '预计开始'}><Input placeholder="YYYY-MM-DD" /></Form.Item></Col>
            <Col span={8}><Form.Item name="deadline" label={t.deadline}><Input placeholder="YYYY-MM-DD" /></Form.Item></Col>
          </Row>
          <Form.Item name="desc" label={locale === 'en' ? 'Description' : '描述'}><Input.TextArea rows={3} /></Form.Item>
        </Form>
      </Modal>

      <Drawer
        open={Boolean(detail)}
        width={650}
        onClose={() => setDetail(null)}
        title={detail ? `#${detail.id} ${detail.name}` : ''}
        extra={
          detail && (
            <Popconfirm title={t.confirmDelete} disabled={!writeMode} onConfirm={() => void handleDelete(detail.id)}>
              <Button danger size="small" icon={<DeleteOutlined />} disabled={!writeMode}>{t.delete}</Button>
            </Popconfirm>
          )
        }
      >
        {detail && (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions bordered size="small" column={3}>
              <Descriptions.Item label={t.status}><StatusTag status={detail.status} locale={locale} /></Descriptions.Item>
              <Descriptions.Item label={t.priority}><PriorityTag pri={detail.pri} /></Descriptions.Item>
              <Descriptions.Item label={t.type}>{detail.type}</Descriptions.Item>
              <Descriptions.Item label={t.assignee}>{detail.assignedName || detail.assignedTo || '-'}</Descriptions.Item>
              <Descriptions.Item label={t.estimate}>{detail.estimate}h</Descriptions.Item>
              <Descriptions.Item label={t.consumed}>{detail.consumed}h / {detail.left}h</Descriptions.Item>
            </Descriptions>

            <Card size="small" title={locale === 'en' ? 'Description' : '任务描述'}>
              <SafeHtml html={detail.desc} emptyText={t.noData} />
            </Card>

            <Card size="small" title={<span><ClockCircleOutlined /> {t.recordWorkhour}</span>}>
              <Form form={workhourForm} layout="vertical" disabled={!writeMode}>
                <Row gutter={12}>
                  <Col span={8}><Form.Item name="date" label={locale === 'en' ? 'Date' : '日期'}><Input placeholder="YYYY-MM-DD" /></Form.Item></Col>
                  <Col span={8}><Form.Item name="consumed" label={t.consumed} rules={[{ required: true }]}><InputNumber min={0.5} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
                  <Col span={8}><Form.Item name="left" label={t.left}><InputNumber min={0} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
                </Row>
                <Form.Item name="work" label={locale === 'en' ? 'Work Summary' : '工作内容'}><Input /></Form.Item>
                <Button type="primary" disabled={!writeMode} onClick={() => void handleRecordWorkhour()}>{t.recordWorkhour}</Button>
              </Form>
            </Card>

            <Card size="small" title={t.actions}>
              <Form form={transForm} layout="vertical" disabled={!writeMode}>
                <Row gutter={12}>
                  <Col span={8}>
                    <Form.Item name="action" label={t.actions}>
                      <Select options={[
                        { value: 'start', label: t.start },
                        { value: 'pause', label: t.pause },
                        { value: 'restart', label: t.restart },
                        { value: 'finish', label: t.finish },
                        { value: 'close', label: t.close },
                        { value: 'activate', label: t.activate },
                        { value: 'cancel', label: t.cancel },
                        { value: 'assign', label: t.assign },
                        { value: 'comment', label: t.comment },
                      ]} />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item name="assignedTo" label={t.assignee}>
                      <Select allowClear showSearch optionFilterProp="label" options={assigneeOptions} />
                    </Form.Item>
                  </Col>
                  <Col span={4}><Form.Item name="consumed" label={t.consumed}><InputNumber min={0} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
                  <Col span={4}><Form.Item name="left" label={t.left}><InputNumber min={0} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
                </Row>
                <Form.Item name="comment" label={t.comment}><Input.TextArea rows={2} /></Form.Item>
                <Button type="primary" disabled={!writeMode} onClick={() => void handleTransition()}>{t.submit}</Button>
              </Form>
            </Card>

            {detail.efforts && detail.efforts.length > 0 && (
              <Card size="small" title={t.efforts}>
                <Table
                  rowKey="id"
                  size="small"
                  pagination={false}
                  dataSource={detail.efforts}
                  columns={[
                    { title: locale === 'en' ? 'Date' : '日期', dataIndex: 'date', width: 112, sorter: (a, b) => compareDate(a.date, b.date) },
                    { title: locale === 'en' ? 'User' : '记录人', dataIndex: 'account', width: 108, sorter: (a, b) => compareText(a.account, b.account) },
                    { title: t.consumed, dataIndex: 'consumed', width: 88, sorter: (a, b) => compareNumber(a.consumed, b.consumed) },
                    { title: t.left, dataIndex: 'left', width: 88, sorter: (a, b) => compareNumber(a.left, b.left) },
                    { title: locale === 'en' ? 'Work' : '内容', dataIndex: 'work' },
                  ]}
                />
              </Card>
            )}

            <Divider style={{ margin: '4px 0' }} />
            <Card size="small" title={t.history}>
              <ActionHistoryList actions={detail.actions} emptyText={t.noData} />
            </Card>
          </Space>
        )}
      </Drawer>
    </Space>
  );
};
