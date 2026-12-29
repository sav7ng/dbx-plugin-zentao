import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Popconfirm,
  Row,
  Segmented,
  Select,
  Space,
  Table,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  BugOutlined,
  CheckCircleOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExportOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { CopyableId } from '../components/CopyableId';
import { DailyReportAction } from '../components/DailyReportAction';
import { DashboardCharts } from '../components/DashboardCharts';
import { DashboardGreetingBanner } from '../components/DashboardGreetingBanner';
import { KpiCard } from '../components/KpiCard';
import { PriorityTag, SeverityTag, StatusTag } from '../components/StatusTag';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { compareDate, compareNumber, compareText } from '../utils/sort';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Bug, MyDashboardData, Story, Task, Todo } from '../types/zentao';

type TabKey = 'todos' | 'tasks' | 'bugs' | 'stories';

export const MyDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { connectionId, locale, t, writeMode, refreshTick, status, users, setPendingExecutionNav, relogin } = useWorkbench();
  const [activeTab, setActiveTab] = useState<TabKey>('tasks');
  const [loading, setLoading] = useState(false);
  const [relogging, setRelogging] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<MyDashboardData | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<number | null>(null);
  const [activeTaskAction, setActiveTaskAction] = useState<string | undefined>(undefined);
  const [todoModalOpen, setTodoModalOpen] = useState(false);
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null);
  const [todoForm] = Form.useForm();

  const openTaskDrawer = (id: number, action?: string) => {
    setActiveTaskAction(action);
    setActiveTaskId(id);
  };

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (status?.profile?.account) {
      map.set(status.profile.account, status.profile.realname || status.profile.account);
    }
    for (const u of users) {
      if (u.account) map.set(u.account, u.realname || u.account);
    }
    for (const item of data?.assignedTasks || []) {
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
  }, [status?.profile, users, data?.assignedTasks]);

  const load = useCallback(async () => {
    if (!connectionId) return;
    setLoading(true);
    setError('');
    try {
      const res = await invokeRPC<MyDashboardData>('zentao/my/dashboard', { connectionId });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [connectionId]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const openCreateTodo = () => {
    setEditingTodo(null);
    todoForm.resetFields();
    todoForm.setFieldsValue({ type: 'custom', pri: 3, date: new Date().toISOString().slice(0, 10) });
    setTodoModalOpen(true);
  };

  const openEditTodo = (todo: Todo) => {
    setEditingTodo(todo);
    todoForm.setFieldsValue({
      name: todo.name,
      date: todo.date,
      type: todo.type || 'custom',
      pri: todo.pri || 3,
      begin: todo.begin,
      end: todo.end,
      desc: todo.desc,
    });
    setTodoModalOpen(true);
  };

  const handleSaveTodo = async () => {
    try {
      const values = await todoForm.validateFields();
      if (editingTodo) {
        await invokeRPC('zentao/todos/update', { connectionId, id: editingTodo.id, ...values });
      } else {
        await invokeRPC('zentao/todos/create', { connectionId, ...values });
      }
      message.success(editingTodo ? 'Updated' : 'Created');
      setTodoModalOpen(false);
      void load();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleTodoTransition = async (id: number, action: string) => {
    try {
      await invokeRPC('zentao/todos/transition', { connectionId, id, action });
      message.success(`${action} OK`);
      void load();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteTodo = async (id: number) => {
    try {
      await invokeRPC('zentao/todos/delete', { connectionId, id });
      message.success('Deleted');
      void load();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRelogin = async () => {
    setRelogging(true);
    try {
      await relogin();
      await load();
      message.success(locale === 'en' ? 'Re-connected to ZenTao' : '已重新连接禅道会话');
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setRelogging(false);
    }
  };

  if (!connectionId) {
    return <Empty description={`${t.noConnection} — ${t.noConnectionHint}`} style={{ padding: 64 }} />;
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <DashboardGreetingBanner
        data={data}
        extra={
          <Space size={8} wrap>
            <DailyReportAction data={data} />
            <Button type="primary" icon={<PlusOutlined />} disabled={!writeMode || data?.pageApiAvailable === false} onClick={openCreateTodo}>
              {t.create} Todo
            </Button>
          </Space>
        }
      />

      {error && <Alert type="error" showIcon message={error} />}
      {data && !data.pageApiAvailable && (
        <Alert
          type="warning"
          showIcon
          message={t.pageApiDegradedTitle}
          description={data.pageApiError || t.pageApiDegradedDesc}
          action={
            <Button size="small" type="primary" ghost loading={relogging} onClick={handleRelogin}>
              {t.relogin}
            </Button>
          }
        />
      )}

      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <KpiCard
            label={locale === 'en' ? 'My Todos (Wait / Doing)' : '我的待办（未开始 / 进行中）'}
            value={data ? data.todoWaitCount + data.todoDoingCount : 0}
            hint={data ? `${data.todoWaitCount} / ${data.todoDoingCount}` : undefined}
            icon={<ClockCircleOutlined />}
            accent="#1677ff"
            active={activeTab === 'todos'}
            onClick={() => setActiveTab('todos')}
          />
        </Col>
        <Col xs={12} md={6}>
          <KpiCard
            label={locale === 'en' ? 'Assigned Tasks' : '指派给我的任务'}
            value={data?.taskCount ?? 0}
            hint={
              data && data.assignedTasks.length < data.taskCount
                ? (locale === 'en' ? `Showing latest ${data.assignedTasks.length} / ${data.taskCount}` : `当前显示前 ${data.assignedTasks.length} / 共 ${data.taskCount} 条`)
                : undefined
            }
            icon={<CheckSquareOutlined />}
            accent="#389e0d"
            active={activeTab === 'tasks'}
            onClick={() => setActiveTab('tasks')}
          />
        </Col>
        <Col xs={12} md={6}>
          <KpiCard
            label={locale === 'en' ? 'Assigned Bugs' : '指派给我的 Bug'}
            value={data?.bugCount ?? 0}
            hint={
              data && data.assignedBugs.length < data.bugCount
                ? (locale === 'en' ? `Showing latest ${data.assignedBugs.length} / ${data.bugCount}` : `当前显示前 ${data.assignedBugs.length} / 共 ${data.bugCount} 条`)
                : undefined
            }
            icon={<BugOutlined />}
            accent="#cf1322"
            active={activeTab === 'bugs'}
            onClick={() => setActiveTab('bugs')}
          />
        </Col>
        <Col xs={12} md={6}>
          <KpiCard
            label={locale === 'en' ? 'Assigned Stories' : '指派给我的需求'}
            value={data?.storyCount ?? 0}
            hint={
              data && data.assignedStories.length < data.storyCount
                ? (locale === 'en' ? `Showing latest ${data.assignedStories.length} / ${data.storyCount}` : `当前显示前 ${data.assignedStories.length} / 共 ${data.storyCount} 条`)
                : undefined
            }
            icon={<FileTextOutlined />}
            accent="#d48806"
            active={activeTab === 'stories'}
            onClick={() => setActiveTab('stories')}
          />
        </Col>
      </Row>

      <DashboardCharts data={data} />

      <Card
        bordered
        title={
          <Segmented<TabKey>
            value={activeTab}
            onChange={setActiveTab}
            options={[
              {
                value: 'todos',
                label: (
                  <>
                    {locale === 'en' ? 'Todos (' : '我的待办 ('}
                    <AnimatedNumber value={data?.todos?.length ?? 0} duration={480} bounceOnChange={false} />
                    {')'}
                  </>
                ),
              },
              {
                value: 'tasks',
                label: (
                  <>
                    {locale === 'en' ? 'Tasks (' : '指派任务 ('}
                    <AnimatedNumber value={data?.taskCount ?? 0} duration={480} bounceOnChange={false} />
                    {')'}
                  </>
                ),
              },
              {
                value: 'bugs',
                label: (
                  <>
                    {'Bugs ('}
                    <AnimatedNumber value={data?.bugCount ?? 0} duration={480} bounceOnChange={false} />
                    {')'}
                  </>
                ),
              },
              {
                value: 'stories',
                label: (
                  <>
                    {locale === 'en' ? 'Stories (' : '指派需求 ('}
                    <AnimatedNumber value={data?.storyCount ?? 0} duration={480} bounceOnChange={false} />
                    {')'}
                  </>
                ),
              },
            ]}
          />
        }
      >
        {activeTab === 'todos' && (
          <Table<Todo>
            rowKey="id"
            loading={loading}
            size="middle"
            dataSource={data?.todos || []}
            pagination={{ pageSize: 15, showSizeChanger: true }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
              { title: t.title, dataIndex: 'name', ellipsis: true, sorter: (a, b) => compareText(a.name, b.name) },
              { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
              { title: locale === 'en' ? 'Date' : '日期', dataIndex: 'date', width: 122, sorter: (a, b) => compareDate(a.date, b.date) },
              {
                title: t.actions,
                width: 210,
                render: (_, row) => (
                  <Space size={4}>
                    {row.status === 'wait' && (
                      <Tooltip title={t.start}>
                        <Button size="small" type="text" icon={<PlayCircleOutlined />} disabled={!writeMode} onClick={() => void handleTodoTransition(row.id, 'start')} />
                      </Tooltip>
                    )}
                    {(row.status === 'wait' || row.status === 'doing') && (
                      <Tooltip title={t.finish}>
                        <Button size="small" type="text" icon={<CheckCircleOutlined />} disabled={!writeMode} onClick={() => void handleTodoTransition(row.id, 'finish')} />
                      </Tooltip>
                    )}
                    {(row.status === 'done' || row.status === 'closed') && (
                      <Tooltip title={t.activate}>
                        <Button size="small" type="text" icon={<RollbackOutlined />} disabled={!writeMode} onClick={() => void handleTodoTransition(row.id, 'activate')} />
                      </Tooltip>
                    )}
                    <Tooltip title={t.edit}>
                      <Button size="small" type="text" icon={<EditOutlined />} disabled={!writeMode} onClick={() => openEditTodo(row)} />
                    </Tooltip>
                    <Popconfirm title={t.confirmDelete} disabled={!writeMode} onConfirm={() => void handleDeleteTodo(row.id)}>
                      <Button size="small" type="text" danger icon={<DeleteOutlined />} disabled={!writeMode} />
                    </Popconfirm>
                  </Space>
                ),
              },
            ]}
          />
        )}

        {activeTab === 'tasks' && (
          <Table<Task>
            rowKey="id"
            loading={loading}
            size="middle"
            dataSource={data?.assignedTasks || []}
            pagination={{ pageSize: 15 }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
              {
                title: t.title,
                dataIndex: 'name',
                ellipsis: true,
                sorter: (a, b) => compareText(a.name, b.name),
                render: (val, row) => <a onClick={() => openTaskDrawer(row.id)}>{val}</a>,
              },
              { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
              { title: t.consumed, dataIndex: 'consumed', width: 96, sorter: (a, b) => compareNumber(a.consumed, b.consumed) },
              { title: t.left, dataIndex: 'left', width: 96, sorter: (a, b) => compareNumber(a.left, b.left) },
              { title: t.deadline, dataIndex: 'deadline', width: 120, sorter: (a, b) => compareDate(a.deadline, b.deadline) },
              {
                title: t.actions,
                width: 196,
                render: (_, row) => (
                  <Space size={2}>
                    {row.status === 'wait' && (
                      <Tooltip title={t.start}>
                        <Button
                          size="small"
                          type="text"
                          icon={<PlayCircleOutlined />}
                          onClick={() => openTaskDrawer(row.id, 'start')}
                        />
                      </Tooltip>
                    )}
                    {['wait', 'doing', 'pause'].includes(row.status) && (
                      <Tooltip title={t.finish}>
                        <Button
                          size="small"
                          type="text"
                          icon={<CheckCircleOutlined />}
                          onClick={() => openTaskDrawer(row.id, 'finish')}
                        />
                      </Tooltip>
                    )}
                    <Button
                      type="link"
                      size="small"
                      onClick={() => openTaskDrawer(row.id)}
                    >
                      {locale === 'en' ? 'Operate' : '操作'}
                    </Button>
                    <Tooltip title={locale === 'en' ? 'Open in Tasks' : '前往任务管理'}>
                      <Button
                        size="small"
                        type="text"
                        icon={<ExportOutlined />}
                        onClick={() => {
                          if (row.execution) {
                            setPendingExecutionNav({
                              projectId: row.project || 0,
                              executionId: row.execution,
                              taskId: row.id,
                            });
                          }
                          navigate('/tasks');
                        }}
                      />
                    </Tooltip>
                  </Space>
                ),
              },
            ]}
          />
        )}

        {activeTab === 'bugs' && (
          <Table<Bug>
            rowKey="id"
            loading={loading}
            size="middle"
            dataSource={data?.assignedBugs || []}
            pagination={{ pageSize: 15 }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: t.severity, dataIndex: 'severity', width: 92, sorter: (a, b) => compareNumber(a.severity, b.severity), render: (v) => <SeverityTag severity={v} /> },
              { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
              { title: t.title, dataIndex: 'title', ellipsis: true, sorter: (a, b) => compareText(a.title, b.title) },
              { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
              { title: t.deadline, dataIndex: 'deadline', width: 120, sorter: (a, b) => compareDate(a.deadline, b.deadline) },
              {
                title: t.actions,
                width: 90,
                render: () => (
                  <Button type="link" size="small" onClick={() => navigate('/bugs')}>
                    {locale === 'en' ? 'Open' : '查看'}
                  </Button>
                ),
              },
            ]}
          />
        )}

        {activeTab === 'stories' && (
          <Table<Story>
            rowKey="id"
            loading={loading}
            size="middle"
            dataSource={data?.assignedStories || []}
            pagination={{ pageSize: 15 }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
              { title: t.title, dataIndex: 'title', ellipsis: true, sorter: (a, b) => compareText(a.title, b.title) },
              { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
              { title: locale === 'en' ? 'Stage' : '阶段', dataIndex: 'stage', width: 118, sorter: (a, b) => compareText(a.stage, b.stage) },
              { title: t.estimate, dataIndex: 'estimate', width: 96, sorter: (a, b) => compareNumber(a.estimate, b.estimate) },
              {
                title: t.actions,
                width: 90,
                render: () => (
                  <Button type="link" size="small" onClick={() => navigate('/stories')}>
                    {locale === 'en' ? 'Open' : '查看'}
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Card>

      <TaskDetailDrawer
        taskId={activeTaskId}
        initialAction={activeTaskAction}
        assigneeOptions={assigneeOptions}
        onClose={() => {
          setActiveTaskId(null);
          setActiveTaskAction(undefined);
        }}
        onChanged={() => void load()}
        onOpenInTasks={(task) => {
          if (task.execution) {
            setPendingExecutionNav({
              projectId: task.project || 0,
              executionId: task.execution,
              taskId: task.id,
            });
          }
          setActiveTaskId(null);
          setActiveTaskAction(undefined);
          navigate('/tasks');
        }}
      />

      <Modal
        open={todoModalOpen}
        title={editingTodo ? `${t.edit} Todo #${editingTodo.id}` : `${t.create} Todo`}
        onCancel={() => setTodoModalOpen(false)}
        onOk={() => void handleSaveTodo()}
        okText={t.save}
        cancelText={t.cancel}
      >
        <Form form={todoForm} layout="vertical">
          <Form.Item name="name" label={t.title} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="date" label={locale === 'en' ? 'Date' : '日期'}>
                <Input placeholder="YYYY-MM-DD" />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="pri" label={t.priority}>
                <InputNumber min={1} max={4} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="type" label={t.type}>
                <Select options={[{ value: 'custom', label: 'custom' }, { value: 'task', label: 'task' }, { value: 'bug', label: 'bug' }, { value: 'story', label: 'story' }]} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="desc" label={locale === 'en' ? 'Description' : '描述'}>
            <Input.TextArea rows={3} />
          </Form.Item>
          {users.length > 0 && editingTodo && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {locale === 'en' ? 'Tip: use MCP transition_todo or ZenTao UI for cross-user assignment.' : '提示：可配合顶部状态按钮完成开始、完成与激活操作。'}
            </Typography.Text>
          )}
        </Form>
      </Modal>
    </Space>
  );
};
