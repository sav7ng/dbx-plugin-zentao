import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Drawer,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Row,
  Select,
  Space,
  Spin,
  Table,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExportOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PushpinFilled,
  PushpinOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import { invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Task } from '../types/zentao';
import { compareDate, compareNumber, compareText } from '../utils/sort';
import { formatTaskType } from '../utils/zentaoEnums';
import { ActionHistoryList } from './ActionHistoryList';
import { CopyableId } from './CopyableId';
import { StringDatePicker, todayLocal } from './DateInputs';
import { SafeHtml } from './SafeHtml';
import { PriorityTag, StatusTag } from './StatusTag';
import { TaskEditModal } from './TaskEditModal';

interface AssigneeOption {
  value: string;
  label: string;
}

interface TaskDetailDrawerProps {
  taskId: number | null;
  executionId?: number;
  initialAction?: string;
  assigneeOptions: AssigneeOption[];
  onClose: () => void;
  onChanged: () => void;
  onOpenInTasks?: (task: Task) => void;
}

function defaultActionForStatus(status?: string): string {
  switch ((status || '').toLowerCase()) {
    case 'wait':
      return 'start';
    case 'doing':
      return 'finish';
    case 'pause':
      return 'restart';
    case 'done':
      return 'close';
    default:
      return 'comment';
  }
}

export const TaskDetailDrawer: React.FC<TaskDetailDrawerProps> = ({
  taskId,
  executionId,
  initialAction,
  assigneeOptions,
  onClose,
  onChanged,
  onOpenInTasks,
}) => {
  const { connectionId, locale, t, status, isPinned, togglePin } = useWorkbench();
  const isEn = locale === 'en';
  const taskPinned = taskId !== null && taskId > 0 ? isPinned('task', taskId) : false;
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<Task | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [transForm] = Form.useForm();
  const [workhourForm] = Form.useForm();

  const watchedAction = Form.useWatch('action', transForm) as string | undefined;

  const mergedAssigneeOptions = useMemo(() => {
    const opts = [...assigneeOptions];
    if (detail?.assignedTo && detail.assignedTo !== 'closed') {
      const exists = opts.some((opt) => opt.value === detail.assignedTo);
      if (!exists) {
        opts.unshift({
          value: detail.assignedTo,
          label:
            detail.assignedName && detail.assignedName !== detail.assignedTo
              ? `${detail.assignedName} (${detail.assignedTo})`
              : detail.assignedTo,
        });
      }
    }
    for (const acc of detail?.mailto || []) {
      if (acc && !opts.some((opt) => opt.value === acc)) {
        opts.push({ value: acc, label: acc });
      }
    }
    return opts;
  }, [assigneeOptions, detail?.assignedTo, detail?.assignedName, detail?.mailto]);

  const mailtoDisplay = useMemo(() => {
    if (!detail?.mailto?.length) return '';
    const labelMap = new Map(mergedAssigneeOptions.map((opt) => [opt.value, opt.label]));
    return detail.mailto.map((acc) => labelMap.get(acc) || acc).join('、');
  }, [detail?.mailto, mergedAssigneeOptions]);

  const defaultAssigneeForTask = useCallback(
    (task: Task): string | undefined => {
      if (task.assignedTo && task.assignedTo !== 'closed') {
        return task.assignedTo;
      }
      return status?.profile?.account || undefined;
    },
    [status?.profile?.account],
  );

  const applyFormDefaults = useCallback(
    (task: Task, preferredAction?: string) => {
      const nextAction = preferredAction || defaultActionForStatus(task.status);
      transForm.resetFields();
      transForm.setFieldsValue({
        action: nextAction,
        assignedTo: defaultAssigneeForTask(task),
        consumed: nextAction === 'finish' && task.left > 0 ? task.left : undefined,
        left: nextAction === 'finish' ? 0 : task.left,
      });
      workhourForm.resetFields();
      workhourForm.setFieldsValue({
        date: todayLocal(),
        consumed: 1,
        left: Math.max(0, (task.left || 0) - 1),
      });
    },
    [transForm, workhourForm, defaultAssigneeForTask],
  );

  const loadTask = useCallback(
    async (id: number, preferredAction?: string) => {
      if (!connectionId) return;
      setLoading(true);
      setError('');
      try {
        const task = await invokeRPC<Task>('zentao/tasks/get', { connectionId, id });
        setDetail(task);
        applyFormDefaults(task, preferredAction);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [connectionId, applyFormDefaults],
  );

  useEffect(() => {
    if (taskId !== null && taskId > 0) {
      setDetail(null);
      void loadTask(taskId, initialAction);
    } else {
      setDetail(null);
      setError('');
    }
  }, [taskId, initialAction, loadTask]);

  const selectQuickAction = (action: string) => {
    if (!detail) return;
    const currentAssignee = transForm.getFieldValue('assignedTo') as string | undefined;
    transForm.setFieldsValue({
      action,
      assignedTo: currentAssignee || defaultAssigneeForTask(detail),
      consumed: action === 'finish' && detail.left > 0 ? detail.left : undefined,
      left: action === 'finish' ? 0 : detail.left,
    });
  };

  const handleTransition = async () => {
    if (!detail) return;
    try {
      const vals = await transForm.validateFields();
      setSubmitting(true);
      await invokeRPC('zentao/tasks/transition', {
        connectionId,
        id: detail.id,
        executionId: detail.execution || executionId || 0,
        ...vals,
      });
      const label = vals.action === 'finish'
        ? (isEn ? 'Task finished' : '任务已完成')
        : vals.action === 'start'
          ? (isEn ? 'Task started' : '任务已开始')
          : (isEn ? 'Updated' : '操作成功');
      message.success(label);
      onChanged();
      void loadTask(detail.id);
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordWorkhour = async () => {
    if (!detail) return;
    try {
      const vals = await workhourForm.validateFields();
      setRecording(true);
      await invokeRPC('zentao/tasks/recordWorkhour', {
        connectionId,
        taskId: detail.id,
        ...vals,
      });
      message.success(isEn ? 'Workhour recorded' : '工时已登记');
      onChanged();
      void loadTask(detail.id);
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    } finally {
      setRecording(false);
    }
  };

  const handleDelete = async () => {
    if (!detail) return;
    try {
      await invokeRPC('zentao/tasks/delete', { connectionId, id: detail.id });
      message.success(isEn ? 'Deleted' : '任务已删除');
      onChanged();
      onClose();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    }
  };

  const submitLabel = watchedAction === 'finish'
    ? (isEn ? 'Confirm Finish' : '确认完成任务')
    : watchedAction === 'close'
      ? (isEn ? 'Confirm Close' : '确认关闭任务')
      : watchedAction === 'start'
        ? (isEn ? 'Start Task' : '开始任务')
        : t.submit;

  const quickButtons: Array<{ key: string; label: string; icon?: React.ReactNode }> = [
    ...(detail?.status === 'wait'
      ? [{ key: 'start', label: t.start, icon: <PlayCircleOutlined /> }]
      : []),
    ...(detail?.status === 'doing'
      ? [{ key: 'pause', label: t.pause, icon: <PauseCircleOutlined /> }]
      : []),
    ...(detail?.status === 'pause'
      ? [{ key: 'restart', label: t.restart, icon: <PlayCircleOutlined /> }]
      : []),
    ...(detail && ['wait', 'doing', 'pause'].includes(detail.status)
      ? [{ key: 'finish', label: t.finish, icon: <CheckCircleOutlined /> }]
      : []),
    ...(detail?.status === 'done'
      ? [{ key: 'close', label: t.close }]
      : []),
    ...(detail && ['done', 'closed', 'cancel'].includes(detail.status)
      ? [{ key: 'activate', label: t.activate, icon: <RollbackOutlined /> }]
      : []),
    { key: 'assign', label: t.assign },
    { key: 'comment', label: t.comment },
  ];

  return (
    <Drawer
      open={taskId !== null}
      width="min(920px, 88vw)"
      onClose={onClose}
      destroyOnClose={false}
      title={
        detail ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, overflow: 'hidden' }}>
            <CopyableId id={detail.id} prefix="#" asTag />
            <span title={detail.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
              {detail.name}
            </span>
          </div>
        ) : taskId ? (
          `#${taskId}`
        ) : (
          ''
        )
      }
      extra={
        detail && (
          <Space size={6}>
            <Button
              size="small"
              icon={taskPinned ? <PushpinFilled style={{ color: '#d97706' }} /> : <PushpinOutlined />}
              onClick={() => {
                const nowPinned = togglePin({
                  kind: 'task',
                  key: detail.id,
                  label: detail.name,
                  meta: {
                    projectId: detail.project || undefined,
                    executionId: detail.execution || executionId || undefined,
                  },
                });
                message.success(
                  nowPinned
                    ? (isEn ? 'Pinned task to sidebar' : '已将任务置顶到侧栏')
                    : (isEn ? 'Unpinned task' : '已取消置顶'),
                );
              }}
            >
              {taskPinned ? t.pinned : t.pin}
            </Button>
            <Button
              type="primary"
              ghost
              size="small"
              icon={<EditOutlined />}
              onClick={() => setEditOpen(true)}
            >
              {t.edit}
            </Button>
            {onOpenInTasks && (
              <Button
                size="small"
                icon={<ExportOutlined />}
                onClick={() => onOpenInTasks(detail)}
              >
                {isEn ? 'Go to Execution' : '前往所属执行'}
              </Button>
            )}
            <Popconfirm title={t.confirmDelete} onConfirm={() => void handleDelete()}>
              <Button danger size="small" icon={<DeleteOutlined />}>
                {t.delete}
              </Button>
            </Popconfirm>
          </Space>
        )
      }
    >
      <Spin spinning={loading}>
        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
        {detail && (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions bordered size="small" column={3}>
              <Descriptions.Item label={t.status}><StatusTag status={detail.status} locale={locale} /></Descriptions.Item>
              <Descriptions.Item label={t.priority}><PriorityTag pri={detail.pri} /></Descriptions.Item>
              <Descriptions.Item label={t.type}>{formatTaskType(detail.type, locale)}</Descriptions.Item>
              <Descriptions.Item label={t.assignee}>{detail.assignedName || detail.assignedTo || '-'}</Descriptions.Item>
              <Descriptions.Item label={t.estimate}>{detail.estimate}h</Descriptions.Item>
              <Descriptions.Item label={t.consumed}>{detail.consumed}h / {detail.left}h</Descriptions.Item>
              <Descriptions.Item label={t.estStarted}>{detail.estStarted || '-'}</Descriptions.Item>
              <Descriptions.Item label={t.deadline} span={2}>{detail.deadline || '-'}</Descriptions.Item>
              {detail.keywords ? (
                <Descriptions.Item label={t.keywords} span={3}>{detail.keywords}</Descriptions.Item>
              ) : null}
              {mailtoDisplay ? (
                <Descriptions.Item label={t.mailto} span={3}>{mailtoDisplay}</Descriptions.Item>
              ) : null}
            </Descriptions>

            <Card size="small" title={isEn ? 'Description' : '任务描述'}>
              <SafeHtml html={detail.desc} emptyText={t.noData} />
            </Card>

            <Card size="small" title={isEn ? 'Task Transition' : '任务流转 / 完成操作'}>
              <Space size={6} wrap style={{ marginBottom: 12 }}>
                {quickButtons.map((btn) => (
                  <Button
                    key={btn.key}
                    size="small"
                    type={watchedAction === btn.key ? 'primary' : 'default'}
                    ghost={watchedAction === btn.key}
                    icon={btn.icon}
                    onClick={() => selectQuickAction(btn.key)}
                  >
                    {btn.label}
                  </Button>
                ))}
              </Space>

              <Form form={transForm} layout="vertical">
                <Row gutter={12}>
                  <Col span={8}>
                    <Form.Item name="action" label={t.actions}>
                      <Select
                        options={[
                          { value: 'start', label: t.start, disabled: detail.status !== 'wait' },
                          { value: 'pause', label: t.pause, disabled: detail.status !== 'doing' },
                          { value: 'restart', label: t.restart, disabled: detail.status !== 'pause' },
                          { value: 'finish', label: t.finish, disabled: !['wait', 'doing', 'pause'].includes(detail.status) },
                          {
                            value: 'close',
                            label: ['done', 'cancel'].includes(detail.status)
                              ? t.close
                              : (isEn ? 'Close (finish/cancel first)' : '关闭（需先完成/取消）'),
                            disabled: !['done', 'cancel'].includes(detail.status),
                          },
                          { value: 'activate', label: t.activate, disabled: !['done', 'closed', 'cancel'].includes(detail.status) },
                          { value: 'cancel', label: t.cancel, disabled: ['done', 'closed', 'cancel'].includes(detail.status) },
                          { value: 'assign', label: t.assign },
                          { value: 'comment', label: t.comment },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item name="assignedTo" label={t.assignee}>
                      <Select allowClear showSearch optionFilterProp="label" options={mergedAssigneeOptions} />
                    </Form.Item>
                  </Col>
                  <Col span={4}>
                    <Form.Item name="consumed" label={t.consumed}>
                      <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col span={4}>
                    <Form.Item name="left" label={t.left}>
                      <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item name="comment" label={t.comment}>
                  <Input.TextArea rows={2} />
                </Form.Item>
                <Button
                  type="primary"
                  loading={submitting}
                  onClick={() => void handleTransition()}
                >
                  {submitLabel}
                </Button>
              </Form>
            </Card>

            <Card size="small" title={<span><ClockCircleOutlined /> {t.recordWorkhour}</span>}>
              <Form form={workhourForm} layout="vertical">
                <Row gutter={12}>
                  <Col span={8}>
                    <Form.Item name="date" label={isEn ? 'Date' : '日期'}>
                      <StringDatePicker placeholder={isEn ? 'Select date' : '选择日期'} />
                    </Form.Item>
                  </Col>
                  <Col span={8}><Form.Item name="consumed" label={t.consumed} rules={[{ required: true }]}><InputNumber min={0.5} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
                  <Col span={8}><Form.Item name="left" label={t.left}><InputNumber min={0} step={0.5} style={{ width: '100%' }} /></Form.Item></Col>
                </Row>
                <Form.Item name="work" label={isEn ? 'Work Summary' : '工作内容'}><Input /></Form.Item>
                <Button
                  type="primary"
                  loading={recording}
                  onClick={() => void handleRecordWorkhour()}
                >
                  {t.recordWorkhour}
                </Button>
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
                    { title: isEn ? 'Date' : '日期', dataIndex: 'date', width: 112, sorter: (a, b) => compareDate(a.date, b.date) },
                    { title: isEn ? 'User' : '记录人', dataIndex: 'account', width: 108, sorter: (a, b) => compareText(a.account, b.account) },
                    { title: t.consumed, dataIndex: 'consumed', width: 88, sorter: (a, b) => compareNumber(a.consumed, b.consumed) },
                    { title: t.left, dataIndex: 'left', width: 88, sorter: (a, b) => compareNumber(a.left, b.left) },
                    { title: isEn ? 'Work' : '内容', dataIndex: 'work' },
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
      </Spin>
      <TaskEditModal
        taskId={editOpen && detail ? detail.id : null}
        assigneeOptions={mergedAssigneeOptions}
        onClose={() => setEditOpen(false)}
        onSaved={(id) => {
          void loadTask(id);
          onChanged();
        }}
      />
    </Drawer>
  );
};
