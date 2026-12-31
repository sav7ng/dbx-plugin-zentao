import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import { EditOutlined, PlusOutlined, PushpinFilled, PushpinOutlined } from '@ant-design/icons';
import { invokeRPC } from '../bridge/dbx';
import { CopyableId } from '../components/CopyableId';
import { StringDatePicker, isDueToday, todayLocal } from '../components/DateInputs';
import { FilterToolbar } from '../components/FilterToolbar';
import { PageHeader } from '../components/PageHeader';
import { PriorityTag, StatusTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { TaskEditModal } from '../components/TaskEditModal';
import { compareDate, compareNumber, compareText } from '../utils/sort';
import { formatTaskType, getPriorityOptions, getStatusFilterOptions, getTaskTypeOptions } from '../utils/zentaoEnums';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Execution, PagedResult, Task } from '../types/zentao';

export const TasksPage: React.FC = () => {
  const {
    connectionId,
    locale,
    t,
    refreshTick,
    status,
    projects,
    users,
    pendingExecutionNav,
    setPendingExecutionNav,
    remember,
    recall,
    isPinned,
    togglePin,
  } = useWorkbench();

  const currentAccount = status?.profile?.account || '';
  const assigneeInitRef = useRef(Boolean(currentAccount));
  const pendingExecIdRef = useRef<number>(0);
  const [projectId, setProjectId] = useState(0);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [executionId, setExecutionId] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState(currentAccount);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PagedResult<Task>>({ items: [], total: 0, page: 1, limit: 50 });
  const [activeTaskId, setActiveTaskId] = useState<number | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm();

  // Consume deep-link navigation from ProjectsPage / MyDashboardPage / Pinned sidebar.
  useEffect(() => {
    if (pendingExecutionNav) {
      if (pendingExecutionNav.projectId > 0) setProjectId(pendingExecutionNav.projectId);
      pendingExecIdRef.current = pendingExecutionNav.executionId;
      setExecutionId(pendingExecutionNav.executionId);
      if (pendingExecutionNav.taskId) setActiveTaskId(pendingExecutionNav.taskId);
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
        if (pendingExecIdRef.current > 0) {
          const target = pendingExecIdRef.current;
          if (items.some((e) => e.id === target)) {
            setExecutionId(target);
            pendingExecIdRef.current = 0;
          } else {
            // Keep target executionId intact when navigating directly via pin/deep-link.
            pendingExecIdRef.current = 0;
          }
          return;
        }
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

  const handleCreate = async () => {
    try {
      const vals = await form.validateFields();
      await invokeRPC('zentao/tasks/create', { connectionId, execution: executionId, ...vals });
      message.success(locale === 'en' ? 'Task created' : '任务已创建');
      setCreateOpen(false);
      form.resetFields();
      void loadTasks();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  if (!connectionId) return <Empty description={t.noConnectionHint} style={{ padding: 64 }} />;

  const today = todayLocal();

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title={t.navTasks}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={!executionId}
            onClick={() => {
              form.resetFields();
              form.setFieldsValue({
                type: 'devel',
                pri: 3,
                estStarted: todayLocal(),
                assignedTo: assigneeFilter || status?.profile?.account || undefined,
              });
              setCreateOpen(true);
            }}
          >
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
        <Tooltip
          title={
            executionId && isPinned('execution', executionId)
              ? t.unpinFromSidebar
              : t.pinToSidebar
          }
        >
          <Button
            disabled={!executionId}
            icon={
              executionId && isPinned('execution', executionId) ? (
                <PushpinFilled style={{ color: '#d97706' }} />
              ) : (
                <PushpinOutlined />
              )
            }
            aria-label={
              executionId && isPinned('execution', executionId)
                ? t.unpinFromSidebar
                : t.pinToSidebar
            }
            onClick={() => {
              if (!executionId) return;
              const currentExec = executions.find((e) => e.id === executionId);
              const label = currentExec?.name || `#${executionId}`;
              const nowPinned = togglePin({
                kind: 'execution',
                key: executionId,
                label,
                meta: { projectId: currentExec?.project || projectId, executionId },
              });
              message.success(
                nowPinned
                  ? (locale === 'en' ? `Pinned "${label}" to sidebar` : `已置顶执行「${label}」`)
                  : (locale === 'en' ? 'Unpinned execution' : '已取消置顶'),
              );
            }}
          />
        </Tooltip>
        <Select
          style={{ width: 130 }}
          value={statusFilter}
          onChange={setStatusFilter}
          options={getStatusFilterOptions(['wait', 'doing', 'done', 'pause', 'cancel', 'closed'], t.all, locale)}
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
          scroll={{ x: 1180 }}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          rowClassName={(row) => (isDueToday(row.deadline, row.status, today) ? 'zt-row-due-today' : '')}
          columns={[
            { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
            { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
            {
              title: t.title,
              dataIndex: 'name',
              ellipsis: true,
              sorter: (a, b) => compareText(a.name, b.name),
              render: (val, row) => <a onClick={() => setActiveTaskId(row.id)}>{val}</a>,
            },
            {
              title: t.type,
              dataIndex: 'type',
              width: 96,
              sorter: (a, b) => compareText(formatTaskType(a.type, locale), formatTaskType(b.type, locale)),
              render: (v) => formatTaskType(v, locale),
            },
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
            {
              title: t.deadline,
              dataIndex: 'deadline',
              width: 188,
              sorter: (a, b) => compareDate(a.deadline, b.deadline),
              render: (v, row) =>
                isDueToday(row.deadline, row.status, today) ? (
                  <span className="zt-deadline-cell">
                    <span className="zt-due-today-text tabular-nums">{v}</span>
                    <Tag color="error" style={{ margin: 0, lineHeight: '18px' }}>
                      {locale === 'en' ? 'Today' : '今日截止'}
                    </Tag>
                  </span>
                ) : (
                  <span className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>{v || '-'}</span>
                ),
            },
            {
              title: t.actions,
              width: 116,
              fixed: 'right',
              render: (_, row) => {
                const taskPinned = isPinned('task', row.id);
                return (
                  <TableActionGroup>
                    <TableActionButton
                      icon={<EditOutlined />}
                      tooltip={t.edit}
                      tone="primary"
                      onClick={() => setEditingTaskId(row.id)}
                    />
                    <TableActionButton
                      icon={taskPinned ? <PushpinFilled /> : <PushpinOutlined />}
                      tooltip={taskPinned ? t.unpinFromSidebar : t.pinToSidebar}
                      tone={taskPinned ? 'warning' : 'default'}
                      onClick={() => {
                        const nowPinned = togglePin({
                          kind: 'task',
                          key: row.id,
                          label: row.name,
                          meta: {
                            projectId: row.project || projectId,
                            executionId: row.execution || executionId,
                          },
                        });
                        message.success(
                          nowPinned
                            ? (locale === 'en' ? 'Pinned task to sidebar' : '已将任务置顶到侧栏')
                            : (locale === 'en' ? 'Unpinned task' : '已取消置顶'),
                        );
                      }}
                    />
                  </TableActionGroup>
                );
              },
            },
          ]}
        />
      </Card>

      <Modal open={createOpen} title={`${t.create}${locale === 'en' ? ' Task' : '任务'}`} onCancel={() => setCreateOpen(false)} onOk={() => void handleCreate()} width={600}>
        <Form form={form} layout="vertical" initialValues={{ type: 'devel', pri: 3 }}>
          <Form.Item name="name" label={t.title} rules={[{ required: true }]}><Input /></Form.Item>
          <Row gutter={12}>
            <Col span={8}><Form.Item name="type" label={t.type}><Select options={getTaskTypeOptions(locale)} /></Form.Item></Col>
            <Col span={8}><Form.Item name="pri" label={t.priority}><Select options={getPriorityOptions(locale)} /></Form.Item></Col>
            <Col span={8}><Form.Item name="estimate" label={t.estimate}><InputNumber min={0} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="assignedTo" label={t.assignee}>
                <Select allowClear showSearch optionFilterProp="label" options={assigneeOptions} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="estStarted" label={locale === 'en' ? 'Start Date' : '预计开始'}>
                <StringDatePicker placeholder={locale === 'en' ? 'Select start date' : '选择开始日期'} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="deadline" label={t.deadline}>
                <StringDatePicker placeholder={locale === 'en' ? 'Select deadline' : '选择截止日期'} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="desc" label={locale === 'en' ? 'Description' : '描述'}><Input.TextArea rows={3} /></Form.Item>
        </Form>
      </Modal>

      <TaskDetailDrawer
        taskId={activeTaskId}
        executionId={executionId}
        assigneeOptions={assigneeOptions}
        onClose={() => setActiveTaskId(null)}
        onChanged={() => void loadTasks()}
      />

      <TaskEditModal
        taskId={editingTaskId}
        assigneeOptions={assigneeOptions}
        onClose={() => setEditingTaskId(null)}
        onSaved={() => void loadTasks()}
      />
    </Space>
  );
};
