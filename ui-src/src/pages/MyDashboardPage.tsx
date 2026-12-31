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
  Popconfirm,
  Row,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  BugOutlined,
  CheckCircleOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExportOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  PushpinFilled,
  PushpinOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { invokeRPC } from '../bridge/dbx';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { CopyableId } from '../components/CopyableId';
import { DailyReportAction } from '../components/DailyReportAction';
import { DashboardCharts } from '../components/DashboardCharts';
import { DashboardGreetingBanner } from '../components/DashboardGreetingBanner';
import { StringDatePicker, StringTimePicker, isDueToday, sanitizeDateValue, sanitizeTimeValue, todayLocal } from '../components/DateInputs';
import { KpiCard } from '../components/KpiCard';
import { PriorityTag, SeverityTag, StatusTag } from '../components/StatusTag';
import { TableActionButton, TableActionGroup } from '../components/TableActionButton';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { TaskEditModal } from '../components/TaskEditModal';
import { compareDate, compareNumber, compareText } from '../utils/sort';
import { formatStoryStage, getPriorityOptions, getTodoTypeOptions } from '../utils/zentaoEnums';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Bug, MyDashboardData, Story, Task, Todo } from '../types/zentao';

type TabKey = 'todos' | 'tasks' | 'bugs' | 'stories';

const AUTO_REFRESH_INTERVAL_MS = 60_000;
const AUTO_REFRESH_STORAGE_KEY = 'zt:dashboardAutoRefresh';

export const MyDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    connectionId,
    locale,
    t,
    refreshTick,
    refreshUnreadMessages,
    status,
    users,
    setPendingExecutionNav,
    setPendingBugNav,
    setPendingStoryNav,
    relogin,
    isPinned,
    togglePin,
  } = useWorkbench();
  const [activeTab, setActiveTab] = useState<TabKey>('tasks');
  const [loading, setLoading] = useState(false);
  const [bgRefreshing, setBgRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(() => {
    try {
      const v = window.localStorage.getItem(AUTO_REFRESH_STORAGE_KEY);
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  });
  const [relogging, setRelogging] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<MyDashboardData | null>(null);
  const inFlightRef = useRef(false);
  const reqSeqRef = useRef(0);
  const lastUpdatedRef = useRef<number>(0);
  const [activeTaskId, setActiveTaskId] = useState<number | null>(null);
  const [activeTaskAction, setActiveTaskAction] = useState<string | undefined>(undefined);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [todoModalOpen, setTodoModalOpen] = useState(false);
  const [savingTodo, setSavingTodo] = useState(false);
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null);
  const [todoForm] = Form.useForm();
  const watchedTodoType = Form.useWatch('type', todoForm) as string | undefined;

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

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!connectionId) return;
    const silent = Boolean(opts?.silent);
    if (silent && inFlightRef.current) return;

    const seq = ++reqSeqRef.current;
    inFlightRef.current = true;
    if (silent) {
      setBgRefreshing(true);
    } else {
      setLoading(true);
      setError('');
    }
    try {
      const [res] = await Promise.all([
        invokeRPC<MyDashboardData>('zentao/my/dashboard', { connectionId }),
        silent ? refreshUnreadMessages().catch(() => {}) : Promise.resolve(),
      ]);
      if (seq !== reqSeqRef.current) return;
      setData(res);
      if (silent) setError('');
      const now = Date.now();
      lastUpdatedRef.current = now;
      setLastUpdatedAt(now);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      if (!silent) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (seq === reqSeqRef.current) {
        inFlightRef.current = false;
      }
      if (silent) {
        setBgRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, [connectionId, refreshUnreadMessages]);

  useEffect(() => {
    void load();
    return () => {
      reqSeqRef.current += 1;
      inFlightRef.current = false;
    };
  }, [load, refreshTick]);

  useEffect(() => {
    if (!connectionId || !autoRefresh) return;
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void load({ silent: true });
    };
    const timer = window.setInterval(tick, AUTO_REFRESH_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastUpdatedRef.current;
        if (elapsed >= AUTO_REFRESH_INTERVAL_MS) {
          void load({ silent: true });
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [connectionId, autoRefresh, load]);

  const toggleAutoRefresh = useCallback(() => {
    setAutoRefresh((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      message.info(
        next
          ? (locale === 'en' ? 'Background auto-refresh enabled (60s)' : '已开启 60s 后台自动刷新')
          : (locale === 'en' ? 'Background auto-refresh paused' : '已暂停后台自动刷新'),
      );
      return next;
    });
  }, [locale]);

  const openCreateTodo = () => {
    setEditingTodo(null);
    todoForm.resetFields();
    todoForm.setFieldsValue({ type: 'custom', status: 'wait', pri: 3, date: todayLocal() });
    setTodoModalOpen(true);
  };

  const openEditTodo = (todo: Todo) => {
    setEditingTodo(todo);
    todoForm.setFieldsValue({
      name: todo.name,
      date: sanitizeDateValue(todo.date),
      type: todo.type || 'custom',
      status: todo.status || 'wait',
      objectId: todo.idvalue || undefined,
      pri: todo.pri || 3,
      begin: sanitizeTimeValue(todo.begin),
      end: sanitizeTimeValue(todo.end),
      desc: todo.desc,
    });
    setTodoModalOpen(true);
  };

  const handleSaveTodo = async () => {
    let values: Record<string, unknown>;
    try {
      values = await todoForm.validateFields();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : String(err));
      return;
    }
    setSavingTodo(true);
    try {
      if (editingTodo) {
        await invokeRPC('zentao/todos/update', { connectionId, id: editingTodo.id, ...values });
      } else {
        await invokeRPC('zentao/todos/create', { connectionId, ...values });
      }
      message.success(
        editingTodo
          ? (locale === 'en' ? 'Todo updated' : '待办已更新')
          : (locale === 'en' ? 'Todo created' : '待办已创建'),
      );
      setTodoModalOpen(false);
      if (!editingTodo) {
        setActiveTab('todos');
      }
      await load();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingTodo(false);
    }
  };

  const handleTodoTransition = async (id: number, action: string) => {
    try {
      await invokeRPC('zentao/todos/transition', { connectionId, id, action });
      const zhMap: Record<string, string> = {
        start: '待办已开始',
        finish: '待办已完成',
        activate: '待办已激活',
      };
      message.success(
        locale === 'en' ? `Todo updated (${action})` : (zhMap[action] || '操作成功'),
      );
      void load();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteTodo = async (id: number) => {
    try {
      await invokeRPC('zentao/todos/delete', { connectionId, id });
      message.success(locale === 'en' ? 'Todo deleted' : '待办已删除');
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

  const today = todayLocal();

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <DashboardGreetingBanner
        data={data}
        autoRefresh={autoRefresh}
        onToggleAutoRefresh={toggleAutoRefresh}
        refreshing={bgRefreshing}
        lastUpdatedAt={lastUpdatedAt}
        extra={
          <Space size={8} wrap>
            <DailyReportAction data={data} />
            <Button type="primary" icon={<PlusOutlined />} disabled={data?.pageApiAvailable === false} onClick={openCreateTodo}>
              {locale === 'en' ? `${t.create} Todo` : `${t.create}待办`}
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
                    {locale === 'en' ? 'Bugs (' : '指派 Bug ('}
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
            scroll={{ x: 760 }}
            pagination={{ pageSize: 15, showSizeChanger: true }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
              { title: t.title, dataIndex: 'name', ellipsis: true, sorter: (a, b) => compareText(a.name, b.name) },
              { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
              { title: locale === 'en' ? 'Date' : '日期', dataIndex: 'date', width: 122, sorter: (a, b) => compareDate(a.date, b.date) },
              {
                title: t.actions,
                width: 176,
                fixed: 'right',
                render: (_, row) => (
                  <TableActionGroup>
                    {row.status === 'wait' && (
                      <TableActionButton
                        icon={<PlayCircleOutlined />}
                        tooltip={t.start}
                        tone="primary"
                        onClick={() => void handleTodoTransition(row.id, 'start')}
                      />
                    )}
                    {(row.status === 'wait' || row.status === 'doing') && (
                      <TableActionButton
                        icon={<CheckCircleOutlined />}
                        tooltip={t.finish}
                        tone="success"
                        onClick={() => void handleTodoTransition(row.id, 'finish')}
                      />
                    )}
                    {(row.status === 'done' || row.status === 'closed') && (
                      <TableActionButton
                        icon={<RollbackOutlined />}
                        tooltip={t.activate}
                        tone="warning"
                        onClick={() => void handleTodoTransition(row.id, 'activate')}
                      />
                    )}
                    <TableActionButton
                      icon={<EditOutlined />}
                      tooltip={t.edit}
                      onClick={() => openEditTodo(row)}
                    />
                    <Popconfirm title={t.confirmDelete} onConfirm={() => void handleDeleteTodo(row.id)}>
                      <TableActionButton
                        icon={<DeleteOutlined />}
                        tooltip={t.delete}
                        tone="danger"
                      />
                    </Popconfirm>
                  </TableActionGroup>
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
            scroll={{ x: 980 }}
            pagination={{ pageSize: 15 }}
            rowClassName={(row) => (isDueToday(row.deadline, row.status, today) ? 'zt-row-due-today' : '')}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
              {
                title: t.title,
                dataIndex: 'name',
                ellipsis: true,
                sorter: (a, b) => compareText(a.name, b.name),
                render: (val, row) => (
                  <a title={val} onClick={() => openTaskDrawer(row.id)}>
                    {val}
                  </a>
                ),
              },
              { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
              { title: t.consumed, dataIndex: 'consumed', width: 96, sorter: (a, b) => compareNumber(a.consumed, b.consumed) },
              { title: t.left, dataIndex: 'left', width: 96, sorter: (a, b) => compareNumber(a.left, b.left) },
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
                width: 204,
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
                              projectId: row.project || undefined,
                              executionId: row.execution || undefined,
                            },
                          });
                          message.success(
                            nowPinned
                              ? (locale === 'en' ? 'Pinned task to sidebar' : '已将任务置顶到侧栏')
                              : (locale === 'en' ? 'Unpinned task' : '已取消置顶'),
                          );
                        }}
                      />
                      {row.status === 'wait' && (
                        <TableActionButton
                          icon={<PlayCircleOutlined />}
                          tooltip={t.start}
                          tone="primary"
                          onClick={() => openTaskDrawer(row.id, 'start')}
                        />
                      )}
                      {['wait', 'doing', 'pause'].includes(row.status) && (
                        <TableActionButton
                          icon={<CheckCircleOutlined />}
                          tooltip={t.finish}
                          tone="success"
                          onClick={() => openTaskDrawer(row.id, 'finish')}
                        />
                      )}
                      {row.status === 'done' && (
                        <TableActionButton
                          icon={<CloseCircleOutlined />}
                          tooltip={t.close}
                          tone="warning"
                          onClick={() => openTaskDrawer(row.id, 'close')}
                        />
                      )}
                      <TableActionButton
                        icon={<ExportOutlined />}
                        tooltip={locale === 'en' ? 'Open in Tasks' : '前往任务管理'}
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
                    </TableActionGroup>
                  );
                },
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
            scroll={{ x: 820 }}
            pagination={{ pageSize: 15 }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: t.severity, dataIndex: 'severity', width: 92, sorter: (a, b) => compareNumber(a.severity, b.severity), render: (v) => <SeverityTag severity={v} /> },
              { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
              {
                title: t.title,
                dataIndex: 'title',
                ellipsis: true,
                sorter: (a, b) => compareText(a.title, b.title),
                render: (val, row) => (
                  <a
                    title={val}
                    onClick={() => {
                      setPendingBugNav({ productId: row.product || undefined, bugId: row.id });
                      navigate('/bugs');
                    }}
                  >
                    {val}
                  </a>
                ),
              },
              { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
              { title: t.deadline, dataIndex: 'deadline', width: 120, sorter: (a, b) => compareDate(a.deadline, b.deadline) },
              {
                title: t.actions,
                width: 136,
                fixed: 'right',
                render: (_, row) => {
                  const bugPinned = isPinned('bug', row.id);
                  return (
                    <TableActionGroup>
                      <TableActionButton
                        icon={bugPinned ? <PushpinFilled /> : <PushpinOutlined />}
                        tooltip={bugPinned ? t.unpinFromSidebar : t.pinToSidebar}
                        tone={bugPinned ? 'warning' : 'default'}
                        onClick={() => {
                          const nowPinned = togglePin({
                            kind: 'bug',
                            key: row.id,
                            label: row.title,
                            meta: { productId: row.product || undefined },
                          });
                          message.success(
                            nowPinned
                              ? (locale === 'en' ? 'Pinned bug to sidebar' : '已将 Bug 置顶到侧栏')
                              : (locale === 'en' ? 'Unpinned bug' : '已取消置顶'),
                          );
                        }}
                      />
                      <TableActionButton
                        icon={<ExportOutlined />}
                        label={locale === 'en' ? 'Open' : '查看'}
                        tone="primary"
                        onClick={() => {
                          setPendingBugNav({ productId: row.product || undefined, bugId: row.id });
                          navigate('/bugs');
                        }}
                      />
                    </TableActionGroup>
                  );
                },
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
            scroll={{ x: 800 }}
            pagination={{ pageSize: 15 }}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 92, sorter: (a, b) => compareNumber(a.id, b.id), render: (v) => <CopyableId id={v} /> },
              { title: t.priority, dataIndex: 'pri', width: 84, sorter: (a, b) => compareNumber(a.pri, b.pri), render: (v) => <PriorityTag pri={v} /> },
              {
                title: t.title,
                dataIndex: 'title',
                ellipsis: true,
                sorter: (a, b) => compareText(a.title, b.title),
                render: (val, row) => (
                  <a
                    title={val}
                    onClick={() => {
                      setPendingStoryNav({ productId: row.product || undefined, storyId: row.id });
                      navigate('/stories');
                    }}
                  >
                    {val}
                  </a>
                ),
              },
              { title: t.status, dataIndex: 'status', width: 108, sorter: (a, b) => compareText(a.status, b.status), render: (v) => <StatusTag status={v} locale={locale} /> },
              {
                title: locale === 'en' ? 'Stage' : '阶段',
                dataIndex: 'stage',
                width: 118,
                sorter: (a, b) => compareText(formatStoryStage(a.stage, locale), formatStoryStage(b.stage, locale)),
                render: (v) => formatStoryStage(v, locale),
              },
              { title: t.estimate, dataIndex: 'estimate', width: 96, sorter: (a, b) => compareNumber(a.estimate, b.estimate) },
              {
                title: t.actions,
                width: 136,
                fixed: 'right',
                render: (_, row) => {
                  const storyPinned = isPinned('story', row.id);
                  return (
                    <TableActionGroup>
                      <TableActionButton
                        icon={storyPinned ? <PushpinFilled /> : <PushpinOutlined />}
                        tooltip={storyPinned ? t.unpinFromSidebar : t.pinToSidebar}
                        tone={storyPinned ? 'warning' : 'default'}
                        onClick={() => {
                          const nowPinned = togglePin({
                            kind: 'story',
                            key: row.id,
                            label: row.title,
                            meta: { productId: row.product || undefined },
                          });
                          message.success(
                            nowPinned
                              ? (locale === 'en' ? 'Pinned story to sidebar' : '已将需求置顶到侧栏')
                              : (locale === 'en' ? 'Unpinned story' : '已取消置顶'),
                          );
                        }}
                      />
                      <TableActionButton
                        icon={<ExportOutlined />}
                        label={locale === 'en' ? 'Open' : '查看'}
                        tone="primary"
                        onClick={() => {
                          setPendingStoryNav({ productId: row.product || undefined, storyId: row.id });
                          navigate('/stories');
                        }}
                      />
                    </TableActionGroup>
                  );
                },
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

      <TaskEditModal
        taskId={editingTaskId}
        assigneeOptions={assigneeOptions}
        onClose={() => setEditingTaskId(null)}
        onSaved={() => void load()}
      />

      <Modal
        open={todoModalOpen}
        width={560}
        title={
          editingTodo
            ? (locale === 'en' ? `${t.edit} Todo #${editingTodo.id}` : `${t.edit}待办 #${editingTodo.id}`)
            : (locale === 'en' ? `${t.create} Todo` : `${t.create}待办`)
        }
        onCancel={() => setTodoModalOpen(false)}
        onOk={() => void handleSaveTodo()}
        confirmLoading={savingTodo}
        okText={t.save}
        cancelText={t.cancel}
      >
        <Form form={todoForm} layout="vertical">
          <Form.Item name="name" label={t.title} rules={[{ required: !watchedTodoType || watchedTodoType === 'custom' }]}>
            <Input />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="date" label={locale === 'en' ? 'Date' : '日期'}>
                <StringDatePicker placeholder={locale === 'en' ? 'Select date' : '选择日期'} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="type" label={t.type}>
                <Select options={getTodoTypeOptions(locale)} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="pri" label={t.priority}>
                <Select options={getPriorityOptions(locale)} />
              </Form.Item>
            </Col>
          </Row>
          {watchedTodoType && watchedTodoType !== 'custom' && (
            <Form.Item
              name="objectId"
              label={locale === 'en' ? 'Linked Object ID' : '关联对象 ID'}
              rules={[{ required: true, message: locale === 'en' ? 'Object ID is required' : '请填写关联对象 ID' }]}
            >
              <InputNumber min={1} style={{ width: '100%' }} placeholder={locale === 'en' ? 'e.g. 123' : '例如 123'} />
            </Form.Item>
          )}
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="status" label={t.status}>
                <Select
                  options={[
                    { value: 'wait', label: locale === 'en' ? 'Wait' : '未开始' },
                    { value: 'doing', label: locale === 'en' ? 'Doing' : '进行中' },
                    { value: 'done', label: locale === 'en' ? 'Done' : '已完成' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="begin" label={locale === 'en' ? 'Start Time' : '开始时间'}>
                <StringTimePicker placeholder={locale === 'en' ? 'Optional (all day)' : '可选（留空全天）'} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="end" label={locale === 'en' ? 'End Time' : '结束时间'}>
                <StringTimePicker placeholder={locale === 'en' ? 'Optional (all day)' : '可选（留空全天）'} />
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
