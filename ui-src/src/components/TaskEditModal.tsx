import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Progress,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Tooltip,
  Typography,
  message,
} from 'antd';
import { InfoCircleOutlined, RollbackOutlined } from '@ant-design/icons';
import { invokeRPC } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import type { Task } from '../types/zentao';
import { getPriorityOptions, getTaskStatusOptions, getTaskTypeOptions } from '../utils/zentaoEnums';
import { CopyableId } from './CopyableId';
import { StringDatePicker, sanitizeDateValue } from './DateInputs';
import { SafeHtml } from './SafeHtml';

export interface TaskEditModalProps {
  taskId: number | null;
  assigneeOptions: Array<{ value: string; label: string }>;
  onClose: () => void;
  onSaved: (taskId: number) => void;
}

type DescViewMode = 'edit' | 'preview' | 'split';

interface TaskSnapshot {
  name: string;
  desc: string;
  assignedTo: string;
  type: string;
  status: string;
  pri: number;
  keywords: string;
  mailto: string[];
  estStarted: string;
  deadline: string;
  estimate: number;
  left: number;
}

const HTML_OR_IMG_RE = /<[a-z][\s\S]*>|\{\d+\.(?:png|jpe?g|gif|webp|bmp|ico|avif)\}/i;

function normalizeAccountList(list?: string[]): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const acc = String(item || '').trim();
    if (!acc || acc === '0' || seen.has(acc)) continue;
    seen.add(acc);
    out.push(acc);
  }
  return out;
}

function arraysEqualSorted(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, idx) => v === sb[idx]);
}

function computeProgress(consumed: number, left: number, status?: string): number {
  const safeConsumed = Number.isFinite(consumed) && consumed > 0 ? consumed : 0;
  const safeLeft = Number.isFinite(left) && left > 0 ? left : 0;
  if (safeConsumed + safeLeft > 0) {
    return Math.round((safeConsumed / (safeConsumed + safeLeft)) * 100);
  }
  if ((status || '').toLowerCase() === 'done' && safeLeft === 0 && safeConsumed > 0) {
    return 100;
  }
  return 0;
}

export const TaskEditModal: React.FC<TaskEditModalProps> = ({
  taskId,
  assigneeOptions,
  onClose,
  onSaved,
}) => {
  const { connectionId, locale, t, status: channelStatus } = useWorkbench();
  const isEn = locale === 'en';
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [detail, setDetail] = useState<Task | null>(null);
  const [descMode, setDescMode] = useState<DescViewMode>('edit');
  const initialRef = useRef<TaskSnapshot | null>(null);

  const watchedDesc = (Form.useWatch('desc', form) as string | undefined) ?? '';
  const watchedLeft = Form.useWatch('left', form) as number | undefined;
  const watchedStatus = Form.useWatch('status', form) as string | undefined;

  const open = taskId !== null && taskId > 0;

  const loadTask = useCallback(
    async (id: number) => {
      if (!connectionId) return;
      setLoading(true);
      setLoadError('');
      setDetail(null);
      initialRef.current = null;
      form.resetFields();
      try {
        const task = await invokeRPC<Task>('zentao/tasks/get', { connectionId, id });
        const assignedTo = task.assignedTo && task.assignedTo !== 'closed' ? task.assignedTo : '';
        const snap: TaskSnapshot = {
          name: task.name || '',
          desc: task.desc || '',
          assignedTo,
          type: task.type || 'devel',
          status: (task.status || 'wait').toLowerCase(),
          pri: task.pri >= 1 && task.pri <= 4 ? task.pri : 3,
          keywords: task.keywords || '',
          mailto: normalizeAccountList(task.mailto),
          estStarted: sanitizeDateValue(task.estStarted),
          deadline: sanitizeDateValue(task.deadline),
          estimate: Number.isFinite(task.estimate) ? task.estimate : 0,
          left: Number.isFinite(task.left) ? task.left : 0,
        };
        initialRef.current = snap;
        setDetail(task);
        form.setFieldsValue({
          name: snap.name,
          desc: snap.desc,
          assignedTo: snap.assignedTo || undefined,
          type: snap.type,
          status: snap.status,
          pri: snap.pri,
          keywords: snap.keywords,
          mailto: snap.mailto,
          estStarted: snap.estStarted,
          deadline: snap.deadline,
          estimate: snap.estimate,
          left: snap.left,
          comment: '',
        });
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [connectionId, form],
  );

  useEffect(() => {
    if (open && taskId) {
      setDescMode('edit');
      void loadTask(taskId);
    } else {
      setDetail(null);
      setLoadError('');
      initialRef.current = null;
      form.resetFields();
    }
  }, [open, taskId, loadTask, form]);

  const mergedUserOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of assigneeOptions) {
      if (opt.value) map.set(opt.value, opt.label);
    }
    if (detail?.assignedTo && detail.assignedTo !== 'closed' && !map.has(detail.assignedTo)) {
      map.set(
        detail.assignedTo,
        detail.assignedName && detail.assignedName !== detail.assignedTo
          ? `${detail.assignedName} (${detail.assignedTo})`
          : detail.assignedTo,
      );
    }
    for (const acc of detail?.mailto || []) {
      if (acc && !map.has(acc)) {
        map.set(acc, acc);
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [assigneeOptions, detail?.assignedTo, detail?.assignedName, detail?.mailto]);

  const initialDesc = initialRef.current?.desc ?? detail?.desc ?? '';
  const descHasRichContent = useMemo(() => HTML_OR_IMG_RE.test(initialDesc), [initialDesc]);
  const descDirty = watchedDesc !== initialDesc;

  const progressPct = useMemo(
    () =>
      computeProgress(
        detail?.consumed ?? 0,
        typeof watchedLeft === 'number' ? watchedLeft : (detail?.left ?? 0),
        watchedStatus || detail?.status,
      ),
    [detail?.consumed, detail?.left, detail?.status, watchedLeft, watchedStatus],
  );

  const handleSave = async () => {
    if (!taskId || !initialRef.current || !detail) return;
    let vals: Record<string, unknown>;
    try {
      vals = await form.validateFields();
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) return;
      message.error(err instanceof Error ? err.message : String(err));
      return;
    }

    const init = initialRef.current;
    const patch: Record<string, unknown> = { connectionId, id: taskId };
    let changed = false;

    const nextName = String(vals.name ?? '').trim();
    if (nextName !== init.name) {
      patch.name = nextName;
      changed = true;
    }

    const nextDesc = String(vals.desc ?? '');
    if (nextDesc !== init.desc) {
      patch.desc = nextDesc;
      changed = true;
    }

    const nextAssignedTo = String(vals.assignedTo ?? '').trim();
    if (nextAssignedTo !== init.assignedTo) {
      patch.assignedTo = nextAssignedTo;
      changed = true;
    }

    const nextType = String(vals.type ?? '').trim();
    if (nextType !== init.type) {
      patch.type = nextType;
      changed = true;
    }

    const nextStatus = String(vals.status ?? '').trim().toLowerCase();
    if (nextStatus !== init.status) {
      patch.status = nextStatus;
      changed = true;
    }

    const nextPri = Number(vals.pri ?? init.pri);
    if (nextPri !== init.pri) {
      patch.pri = nextPri;
      changed = true;
    }

    const nextKeywords = String(vals.keywords ?? '').trim();
    if (nextKeywords !== init.keywords) {
      patch.keywords = nextKeywords;
      changed = true;
    }

    const nextMailto = normalizeAccountList(vals.mailto as string[] | undefined);
    if (!arraysEqualSorted(nextMailto, init.mailto)) {
      patch.mailto = nextMailto;
      changed = true;
    }

    const nextEstStarted = sanitizeDateValue(vals.estStarted as string | undefined);
    if (nextEstStarted !== init.estStarted) {
      patch.estStarted = nextEstStarted;
      changed = true;
    }

    const nextDeadline = sanitizeDateValue(vals.deadline as string | undefined);
    if (nextDeadline !== init.deadline) {
      patch.deadline = nextDeadline;
      changed = true;
    }

    const nextEstimate = typeof vals.estimate === 'number' && Number.isFinite(vals.estimate) ? vals.estimate : 0;
    if (nextEstimate !== init.estimate) {
      patch.estimate = nextEstimate;
      changed = true;
    }

    const nextLeft = typeof vals.left === 'number' && Number.isFinite(vals.left) ? vals.left : 0;
    if (nextLeft !== init.left) {
      patch.left = nextLeft;
      changed = true;
    }

    const nextComment = String(vals.comment ?? '').trim();
    if (nextComment) {
      patch.comment = nextComment;
      changed = true;
    }

    if (!changed) {
      message.info(isEn ? 'No changes made' : '未检测到内容变更');
      onClose();
      return;
    }

    setSaving(true);
    try {
      await invokeRPC('zentao/tasks/update', patch);
      message.success(isEn ? 'Task updated' : '任务已更新');
      onSaved(taskId);
      onClose();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      centered
      destroyOnClose
      width="min(1040px, 92vw)"
      onCancel={onClose}
      onOk={() => void handleSave()}
      okText={t.save}
      cancelText={t.cancel}
      okButtonProps={{ disabled: loading || Boolean(loadError) || !detail }}
      confirmLoading={saving}
      styles={{ body: { maxHeight: '72vh', overflowY: 'auto', paddingTop: 12 } }}
      title={
        <Space size={8}>
          {taskId ? <CopyableId id={taskId} prefix="#" asTag /> : null}
          <span>{t.editTask}</span>
        </Space>
      }
    >
      <Spin spinning={loading}>
        {loadError && (
          <Alert type="error" showIcon message={loadError} style={{ marginBottom: 12 }} />
        )}
        {channelStatus && !channelStatus.pageApiAvailable && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message={
              isEn
                ? 'Built-in JSON channel is unavailable: status, left hours, keywords, mailto, and comment require a page session.'
                : '内置页面 JSON 通道当前不可用：任务状态、预计剩余、关键词、抄送给与备注依赖页面会话，基础字段仍可通过 REST v1 更新。'
            }
          />
        )}
        {detail && (
          <Form form={form} layout="vertical" requiredMark="optional">
            <Row gutter={[16, 16]}>
              {/* Left column: Name, Description (Edit / Preview / Split), Comment */}
              <Col xs={24} lg={15}>
                <Form.Item
                  name="name"
                  label={
                    <span>
                      <span style={{ color: '#ff4d4f', marginRight: 4 }}>*</span>
                      {t.title}
                    </span>
                  }
                  rules={[
                    {
                      validator: async (_, val) => {
                        if (!String(val ?? '').trim()) {
                          throw new Error(isEn ? 'Task name is required' : '请输入任务名称');
                        }
                      },
                    },
                  ]}
                >
                  <Input
                    maxLength={255}
                    placeholder={isEn ? 'Enter task title' : '请输入任务名称'}
                  />
                </Form.Item>

                <div style={{ marginBottom: 16 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <Typography.Text strong style={{ fontSize: 13 }}>
                      {t.description}
                    </Typography.Text>
                    <Segmented<DescViewMode>
                      size="small"
                      value={descMode}
                      onChange={setDescMode}
                      options={[
                        { value: 'edit', label: t.editSource },
                        { value: 'preview', label: t.preview },
                        { value: 'split', label: t.splitView },
                      ]}
                    />
                  </div>

                  {descHasRichContent && (
                    <div className="zt-task-edit-hint">
                      <span>
                        <InfoCircleOutlined style={{ marginRight: 6 }} />
                        {isEn
                          ? 'Original description contains HTML/images; leaving it unchanged preserves it verbatim.'
                          : '原描述含富文本/图片，未修改时将原样保留。'}
                      </span>
                      {descDirty && (
                        <Button
                          size="small"
                          type="link"
                          icon={<RollbackOutlined />}
                          style={{ paddingInline: 4 }}
                          onClick={() => form.setFieldValue('desc', initialDesc)}
                        >
                          {isEn ? 'Reset' : '恢复原描述'}
                        </Button>
                      )}
                    </div>
                  )}

                  {descMode === 'edit' && (
                    <Form.Item name="desc" noStyle>
                      <Input.TextArea
                        autoSize={{ minRows: 10, maxRows: 18 }}
                        placeholder={isEn ? 'Task description (plain text or HTML)' : '请输入任务描述（支持纯文本或 HTML）'}
                        className={descHasRichContent ? 'mono-text' : undefined}
                      />
                    </Form.Item>
                  )}

                  {descMode === 'preview' && (
                    <>
                      <Form.Item name="desc" hidden>
                        <Input.TextArea />
                      </Form.Item>
                      <div className="zt-task-edit-preview">
                        <SafeHtml html={watchedDesc} emptyText={t.noData} />
                      </div>
                    </>
                  )}

                  {descMode === 'split' && (
                    <div className="zt-task-edit-split">
                      <Form.Item name="desc" noStyle>
                        <Input.TextArea
                          autoSize={{ minRows: 10, maxRows: 18 }}
                          placeholder={isEn ? 'Task description (plain text or HTML)' : '请输入任务描述（支持纯文本或 HTML）'}
                          className={descHasRichContent ? 'mono-text' : undefined}
                        />
                      </Form.Item>
                      <div className="zt-task-edit-preview">
                        <SafeHtml html={watchedDesc} emptyText={t.noData} />
                      </div>
                    </div>
                  )}
                </div>

                <Form.Item name="comment" label={t.comment} style={{ marginBottom: 0 }}>
                  <Input.TextArea
                    rows={2}
                    placeholder={isEn ? 'Optional note for this update' : '可选：记录本次修改说明'}
                  />
                </Form.Item>
              </Col>

              {/* Right column: Basic Info & Workhours */}
              <Col xs={24} lg={9}>
                <Space direction="vertical" size={14} style={{ width: '100%' }}>
                  <Card size="small" className="zt-task-edit-section" title={t.basicInfo}>
                    <Form.Item name="assignedTo" label={t.assignee} style={{ marginBottom: 12 }}>
                      <Select
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder={isEn ? 'Select assignee' : '选择指派人'}
                        options={mergedUserOptions}
                      />
                    </Form.Item>

                    <Row gutter={10}>
                      <Col span={12}>
                        <Form.Item name="type" label={t.type} style={{ marginBottom: 12 }}>
                          <Select options={getTaskTypeOptions(locale)} />
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <Form.Item name="status" label={t.status} style={{ marginBottom: 12 }}>
                          <Select options={getTaskStatusOptions(locale)} />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={10} align="middle">
                      <Col span={12}>
                        <Form.Item name="pri" label={t.priority} style={{ marginBottom: 12 }}>
                          <Select options={getPriorityOptions(locale)} />
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <Form.Item label={t.progress} style={{ marginBottom: 12 }}>
                          <div className="zt-task-edit-readonly-row">
                            <div className="zt-task-edit-progress-ring">
                              <Progress
                                type="circle"
                                size={22}
                                percent={progressPct}
                                showInfo={false}
                                strokeWidth={12}
                              />
                              <span className="tabular-nums">{progressPct}%</span>
                            </div>
                          </div>
                        </Form.Item>
                      </Col>
                    </Row>

                    <Form.Item name="keywords" label={t.keywords} style={{ marginBottom: 12 }}>
                      <Input placeholder={isEn ? 'Comma-separated keywords' : '多个关键词用逗号分隔'} />
                    </Form.Item>

                    <Form.Item name="mailto" label={t.mailto} style={{ marginBottom: 0 }}>
                      <Select
                        mode="multiple"
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder={isEn ? 'Select users to CC' : '选择抄送人'}
                        options={mergedUserOptions}
                      />
                    </Form.Item>
                  </Card>

                  <Card size="small" className="zt-task-edit-section" title={t.workhourInfo}>
                    <Row gutter={10}>
                      <Col span={12}>
                        <Form.Item name="estStarted" label={t.estStarted} style={{ marginBottom: 12 }}>
                          <StringDatePicker placeholder={isEn ? 'Start date' : '选择日期'} />
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <Form.Item name="deadline" label={t.deadline} style={{ marginBottom: 12 }}>
                          <StringDatePicker placeholder={isEn ? 'Deadline' : '选择日期'} />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={10}>
                      <Col span={12}>
                        <Form.Item
                          name="estimate"
                          label={isEn ? 'Initial Est.' : '最初预计'}
                          style={{ marginBottom: 12 }}
                        >
                          <InputNumber min={0} step={0.5} addonAfter="h" style={{ width: '100%' }} />
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <Form.Item
                          label={
                            <Space size={4}>
                              <span>{isEn ? 'Consumed' : '总计消耗'}</span>
                              <Tooltip
                                title={
                                  isEn
                                    ? 'Log workhours in Task Detail to update consumed hours.'
                                    : '请通过任务详情「登记工时」维护消耗工时'
                                }
                              >
                                <InfoCircleOutlined style={{ color: 'var(--zt-text-tertiary)', fontSize: 12 }} />
                              </Tooltip>
                            </Space>
                          }
                          style={{ marginBottom: 12 }}
                        >
                          <div className="zt-task-edit-readonly-row">
                            <span className="tabular-nums">{detail.consumed ?? 0} h</span>
                          </div>
                        </Form.Item>
                      </Col>
                    </Row>

                    <Form.Item
                      name="left"
                      label={isEn ? 'Remaining' : '预计剩余'}
                      style={{ marginBottom: 0 }}
                    >
                      <InputNumber min={0} step={0.5} addonAfter="h" style={{ width: '100%' }} />
                    </Form.Item>
                  </Card>
                </Space>
              </Col>
            </Row>
          </Form>
        )}
      </Spin>
    </Modal>
  );
};
